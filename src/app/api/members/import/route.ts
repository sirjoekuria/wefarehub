import { and, eq, notInArray, sql } from "drizzle-orm";
import { db, persistDb } from "@/db";
import {
  members,
  membershipCards,
  memberCustomFieldDefinitions,
  memberCustomFieldValues,
  organizations,
  pickupStations,
  subscriptionPlans,
} from "@/db/rh-schema";
import { requireUser, requireOrgRole, assertEntitled, getSubscription, audit, HttpError } from "@/lib/authz";
import { fail, ok, body, orgIdOf } from "@/lib/rh-api";

export const dynamic = "force-dynamic";

type ImportRowInput = {
  name?: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  idNumber?: string;
  phone?: string;
  email?: string;
  bikeRegNo?: string;
  bikeModel?: string;
  bikeColor?: string;
  existingQrId?: string;
  pickupStation?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  status?: string;
  suspensionReason?: string;
  joinedDate?: string;
};

const VALID_STATUSES = new Set([
  "pending",
  "active",
  "suspended",
  "inactive",
  "transferred",
  "deceased",
  "archived",
]);

function splitName(raw: string): { firstName: string; middleName: string | null; surname: string } {
  const parts = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (parts.length === 0) return { firstName: "Member", middleName: null, surname: "Unknown" };
  if (parts.length === 1) return { firstName: parts[0], middleName: null, surname: parts[0] };
  if (parts.length === 2) return { firstName: parts[0], middleName: null, surname: parts[1] };
  return {
    firstName: parts[0],
    middleName: parts.slice(1, -1).join(" "),
    surname: parts[parts.length - 1],
  };
}

function normalizeKePhone(raw?: string | null): string | null {
  if (!raw) return null;
  // Take first number if slash-separated like "0720432557/0720103439"
  const first = raw.split("/")[0].trim();
  const digits = first.replace(/[\s()-]/g, "");
  if (!digits) return null;
  if (/^\+2540(7|1)\d{8}$/.test(digits)) return `+254${digits.slice(5)}`;
  if (/^2540(7|1)\d{8}$/.test(digits)) return `+254${digits.slice(4)}`;
  if (/^\+254(7|1)\d{8}$/.test(digits)) return digits;
  if (/^254(7|1)\d{8}$/.test(digits)) return `+${digits}`;
  if (/^0(7|1)\d{8}$/.test(digits)) return `+254${digits.slice(1)}`;
  if (/^(7|1)\d{8}$/.test(digits)) return `+254${digits}`;
  return first;
}

function normalizeDate(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

function normalizeStatus(raw?: string | null): "pending" | "active" | "suspended" | "inactive" | "transferred" | "deceased" | "archived" {
  const s = (raw ?? "").trim().toLowerCase();
  if (VALID_STATUSES.has(s)) {
    return s as "pending" | "active" | "suspended" | "inactive" | "transferred" | "deceased" | "archived";
  }
  return "active";
}

function makeStationCode(name: string, usedCodes: Set<string>): string {
  const base =
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "")
      .slice(0, 10) || "STN";
  let code = base;
  let i = 2;
  while (usedCodes.has(code)) {
    code = `${base.slice(0, 8)}${i++}`;
  }
  usedCodes.add(code);
  return code;
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const rawOrgId = await orgIdOf(req);
    if (!rawOrgId) throw new HttpError(400, "orgId is required.");
    const orgId: number = rawOrgId;
    await requireOrgRole(user.id, orgId, ["owner", "admin", "secretary"]);
    await assertEntitled(orgId);

    const payload = await body<{
      orgId?: number;
      defaultStationId?: number;
      createMissingStations?: boolean;
      skipDuplicates?: boolean;
      rows?: ImportRowInput[];
    }>(req);

    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    if (rows.length === 0) throw new HttpError(400, "No member rows provided.");
    if (rows.length > 5000) throw new HttpError(400, "Maximum 5,000 members per import.");

    const defaultStationId = Number(payload.defaultStationId);
    if (!Number.isFinite(defaultStationId) || defaultStationId <= 0) {
      throw new HttpError(400, "A default pickup station is required.");
    }

    const createMissingStations = Boolean(payload.createMissingStations);
    const skipDuplicates = payload.skipDuplicates !== false;

    const sub = await getSubscription(orgId);
    const [plan] = sub
      ? await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, sub.planCode))
      : [];
    const [currentCountRow] = await db
      .select({ n: sql`count(*)::int` })
      .from(members)
      .where(and(eq(members.orgId, orgId), notInArray(members.status, ["archived", "deceased"])));
    const currentMemberCount = Number(currentCountRow?.n ?? 0);

    if (plan && currentMemberCount + rows.length > plan.maxMembers) {
      throw new HttpError(
        402,
        `Importing ${rows.length} members would exceed your ${plan.name} plan limit (${plan.maxMembers} members, currently ${currentMemberCount}).`,
      );
    }

    const result = await db.transaction(async (tx) => {
      const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId));
      if (!org) throw new HttpError(404, "Organization not found.");

      const existingStations = await tx
        .select()
        .from(pickupStations)
        .where(eq(pickupStations.orgId, orgId));

      const defaultStation = existingStations.find((s) => s.id === defaultStationId && !s.isArchived);
      if (!defaultStation) throw new HttpError(400, "Selected default pickup station was not found.");

      const stationByKey = new Map<string, number>();
      const usedCodes = new Set<string>();
      for (const s of existingStations) {
        usedCodes.add(s.code.toUpperCase());
        if (!s.isArchived) {
          stationByKey.set(s.name.trim().toLowerCase(), s.id);
          stationByKey.set(s.code.trim().toLowerCase(), s.id);
        }
      }

      const existingMembers = await tx
        .select({
          membershipNumber: members.membershipNumber,
          nationalId: members.nationalId,
          existingQrId: members.existingQrId,
          phone: members.phone,
        })
        .from(members)
        .where(eq(members.orgId, orgId));

      const usedNumbers = new Set<string>();
      let maxSeq = 0;
      const prefix = `${org.code}-`;
      for (const m of existingMembers) {
        if (m.membershipNumber) {
          usedNumbers.add(m.membershipNumber);
          if (m.membershipNumber.startsWith(prefix)) {
            const num = Number(m.membershipNumber.slice(prefix.length));
            if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
          }
        }
      }
      if (maxSeq === 0 && existingMembers.length > 0) {
        maxSeq = existingMembers.length;
      }

      const existingNationalIds = new Set(
        existingMembers.map((m) => m.nationalId?.trim()).filter((v): v is string => Boolean(v)),
      );
      const existingQrs = new Set(
        existingMembers.map((m) => m.existingQrId?.trim().toLowerCase()).filter((v): v is string => Boolean(v)),
      );

      // Custom field definitions
      const existingDefs = await tx
        .select()
        .from(memberCustomFieldDefinitions)
        .where(eq(memberCustomFieldDefinitions.orgId, orgId));
      const defByKey = new Map<string, number>();
      for (const d of existingDefs) {
        defByKey.set(d.key.toLowerCase(), d.id);
        defByKey.set(d.label.toLowerCase(), d.id);
      }
      let maxPos = existingDefs.reduce((acc, d) => Math.max(acc, d.position), -1);

      async function getOrCreateField(key: string, label: string, type: "text" | "phone", visibility: "registration" | "admin") {
        const existingId = defByKey.get(key.toLowerCase()) ?? defByKey.get(label.toLowerCase());
        if (existingId) return existingId;
        maxPos += 1;
        const [created] = await tx
          .insert(memberCustomFieldDefinitions)
          .values({
            orgId,
            key,
            label,
            type,
            required: false,
            enabled: true,
            position: maxPos,
            visibility,
            formVersion: org.formVersion,
          })
          .returning();
        defByKey.set(key.toLowerCase(), created.id);
        defByKey.set(label.toLowerCase(), created.id);
        return created.id;
      }

      let imported = 0;
      let skipped = 0;
      let stationsCreated = 0;
      const skippedReasons: Array<{ row: number; name: string; reason: string }> = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const rawName = (r.name ?? "").trim();
        const split = rawName
          ? splitName(rawName)
          : {
              firstName: (r.firstName ?? "").trim() || "Member",
              middleName: (r.middleName ?? "").trim() || null,
              surname: (r.surname ?? "").trim() || (r.firstName ?? "").trim() || "Unknown",
            };

        const displayName = rawName || `${split.firstName} ${split.surname}`.trim();
        if (!split.firstName && !rawName) {
          skipped += 1;
          skippedReasons.push({ row: i + 2, name: displayName, reason: "Missing member name" });
          continue;
        }

        const natId = (r.idNumber ?? "").trim() || null;
        const qrId = (r.existingQrId ?? "").trim() || null;

        if (skipDuplicates) {
          if (natId && existingNationalIds.has(natId)) {
            skipped += 1;
            skippedReasons.push({ row: i + 2, name: displayName, reason: `Duplicate ID Number (${natId})` });
            continue;
          }
          if (qrId && existingQrs.has(qrId.toLowerCase())) {
            skipped += 1;
            skippedReasons.push({ row: i + 2, name: displayName, reason: `Duplicate QR Code (${qrId})` });
            continue;
          }
        }

        // Resolve station
        let stationId = defaultStation.id;
        const stName = (r.pickupStation ?? "").trim().replace(/\s+/g, " ");
        if (stName) {
          const found = stationByKey.get(stName.toLowerCase());
          if (found) {
            stationId = found;
          } else if (createMissingStations) {
            const code = makeStationCode(stName, usedCodes);
            const [createdSt] = await tx
              .insert(pickupStations)
              .values({
                orgId,
                name: stName,
                code,
              })
              .returning();
            stationId = createdSt.id;
            stationByKey.set(stName.toLowerCase(), createdSt.id);
            stationByKey.set(code.toLowerCase(), createdSt.id);
            stationsCreated += 1;
          }
        }

        // Next membership number
        let number = "";
        do {
          maxSeq += 1;
          number = `${org.code}-${String(maxSeq).padStart(4, "0")}`;
        } while (usedNumbers.has(number));
        usedNumbers.add(number);

        const phone = normalizeKePhone(r.phone);
        const email = (r.email ?? "").trim() || null;
        const bikeRegNo = (r.bikeRegNo ?? "").trim() || null;
        const bikeModel = (r.bikeModel ?? "").trim() || null;
        const status = normalizeStatus(r.status);
        const registrationDate = normalizeDate(r.joinedDate) ?? new Date().toISOString().slice(0, 10);

        const [member] = await tx
          .insert(members)
          .values({
            orgId,
            stationId,
            firstName: split.firstName,
            middleName: split.middleName,
            surname: split.surname,
            phone,
            email,
            nationalId: natId,
            idType: natId ? "national_id" : null,
            idNumber: natId,
            bikeRegNo,
            bikeModel,
            membershipNumber: number,
            existingQrId: qrId,
            status,
            source: "csv_import",
            registrationDate,
            approvedBy: user.id,
            approvedAt: new Date(),
          })
          .returning();

        await tx.insert(membershipCards).values({
          orgId,
          memberId: member.id,
          qrPayload: `https://welfare-delta-nine.vercel.app/verify/${number}`,
        });

        // Custom field values
        const customPairs: Array<{ key: string; label: string; type: "text" | "phone"; visibility: "registration" | "admin"; value: string }> = [];
        const color = (r.bikeColor ?? "").trim();
        if (color) customPairs.push({ key: "motorcycle_color", label: "Motorcycle Color", type: "text", visibility: "registration", value: color });
        const emName = (r.emergencyContactName ?? "").trim();
        if (emName) customPairs.push({ key: "emergency_contact_name", label: "Emergency Contact Name", type: "text", visibility: "registration", value: emName });
        const emPhone = normalizeKePhone(r.emergencyContactPhone);
        if (emPhone) customPairs.push({ key: "emergency_contact_phone", label: "Emergency Contact Phone", type: "phone", visibility: "registration", value: emPhone });
        const suspReason = (r.suspensionReason ?? "").trim();
        if (suspReason) customPairs.push({ key: "suspension_reason", label: "Suspension Reason", type: "text", visibility: "admin", value: suspReason });

        for (const cp of customPairs) {
          const fieldId = await getOrCreateField(cp.key, cp.label, cp.type, cp.visibility);
          await tx.insert(memberCustomFieldValues).values({
            memberId: member.id,
            fieldId,
            valueText: cp.value,
          });
        }

        if (natId) existingNationalIds.add(natId);
        if (qrId) existingQrs.add(qrId.toLowerCase());
        imported += 1;
      }

      return { imported, skipped, stationsCreated, skippedReasons };
    });

    await audit(user.id, orgId, "members.csv_imported", {
      entity: "member",
      details: {
        imported: result.imported,
        skipped: result.skipped,
        stationsCreated: result.stationsCreated,
      },
    });
    await persistDb();

    return ok(result, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
