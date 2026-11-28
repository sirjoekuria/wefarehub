import { and, eq, sql } from "drizzle-orm";
import { db, persistDb } from "@/db";
import {
  members, pickupStations, memberCustomFieldDefinitions, memberCustomFieldValues, membershipTransfers,
} from "@/db/rh-schema";
import { requireUser, requireAccess, requireOrgRole, assertEntitled, audit, HttpError } from "@/lib/authz";
import { fail, ok, qnum, body, orgIdOf } from "@/lib/rh-api";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/members/[id]?orgId=
 * Returns full member detail for the authorized caller.
 * - Org admins: any member in their org
 * - Chairpersons: only members at their station
 */
export async function GET(req: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const orgId = qnum(req, "orgId");
    const memberId = Number((await params).id);
    if (!orgId) throw new HttpError(400, "orgId is required.");
    if (!Number.isFinite(memberId)) throw new HttpError(400, "Invalid member id.");

    const access = await requireAccess(user.id, orgId);

    const conds = [eq(members.id, memberId), eq(members.orgId, orgId)];
    // Chairpersons can only view members of their station
    if (access.orgRole === null && access.chairStationId !== null) {
      conds.push(eq(members.stationId, access.chairStationId));
    }

    const rows = await db
      .select()
      .from(members)
      .where(and(...conds));
    const m = rows[0];
    if (!m) throw new HttpError(404, "Member not found.");

    // Station name
    const [stationRow] = await db
      .select({ name: pickupStations.name })
      .from(pickupStations)
      .where(eq(pickupStations.id, m.stationId));

    // Custom field values
    const defs = await db
      .select()
      .from(memberCustomFieldDefinitions)
      .where(eq(memberCustomFieldDefinitions.orgId, orgId));
    const defById = new Map(defs.map((d) => [d.id, d]));
    const values = await db
      .select()
      .from(memberCustomFieldValues)
      .where(eq(memberCustomFieldValues.memberId, memberId));
    const customValues: Record<string, string> = {};
    for (const v of values) {
      const def = defById.get(v.fieldId);
      if (!def) continue;
      const val = v.valueText ?? (v.valueNumber != null ? String(v.valueNumber) : v.valueDate ? String(v.valueDate) : "");
      if (val) customValues[def.label] = val;
    }

    // Transfer count
    const [tRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(membershipTransfers)
      .where(eq(membershipTransfers.memberId, memberId));

    const canViewSensitive =
      access.orgRole === "owner" ||
      access.orgRole === "admin" ||
      access.orgRole === "secretary" ||
      access.chairStationId === m.stationId;

    return ok({
      ...m,
      nationalId: canViewSensitive ? m.nationalId : null,
      idNumber: canViewSensitive ? m.idNumber : null,
      idImageUrl: canViewSensitive ? m.idImageUrl : null,
      idDob: canViewSensitive ? m.idDob : null,
      idIssuedAt: canViewSensitive ? m.idIssuedAt : null,
      idExpiryAt: canViewSensitive ? m.idExpiryAt : null,
      stationName: stationRow?.name ?? "—",
      customValues,
      transferCount: Number(tRow?.n ?? 0),
    });
  } catch (e) {
    return fail(e);
  }
}

/** Association officials only (chairpersons cannot edit member records). */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const orgId = await orgIdOf(req);
    const memberId = Number((await params).id);
    if (!orgId) throw new HttpError(400, "orgId is required.");
    const access = await requireOrgRole(user.id, orgId, ["owner", "admin", "secretary"]);
    await assertEntitled(orgId);

    const [m] = await db.select().from(members).where(and(eq(members.id, memberId), eq(members.orgId, orgId)));
    if (!m) throw new HttpError(404, "Member not found in this workspace.");

    const b = await body<Record<string, unknown>>(req);
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ["firstName", "middleName", "surname", "phone", "altPhone", "email", "area", "dob", "gender", "nationalId", "photoUrl", "bikeRegNo", "bikeModel", "bikeOwnership", "existingQrId"] as const) {
      if (k in b) {
        const val = b[k] == null || String(b[k]).trim() === "" ? null : String(b[k]).trim();
        if ((k === "firstName" || k === "surname") && !val) {
          throw new HttpError(400, `${k === "firstName" ? "First name" : "Surname"} cannot be empty.`);
        }
        set[k] = val;
      }
    }
    if ("idImageUrl" in b) {
      const nextIdImg = b.idImageUrl == null || String(b.idImageUrl).trim() === "" ? null : String(b.idImageUrl).trim();
      if (m.idImageUrl && nextIdImg !== m.idImageUrl) {
        throw new HttpError(409, "ID card / driving licence image cannot be changed once uploaded.");
      }
      if (!m.idImageUrl && nextIdImg) {
        set.idImageUrl = nextIdImg;
      }
    }
    for (const k of ["idType", "idNumber", "idName", "idDob", "idGender", "idIssuedAt", "idExpiryAt"] as const) {
      if (k in b) {
        const val = b[k] == null || String(b[k]).trim() === "" ? null : String(b[k]).trim();
        // Allow filling missing ID metadata when no ID image was uploaded yet or field was blank
        if (!m.idImageUrl || !m[k]) {
          if (val !== null) set[k] = val;
        }
      }
    }
    if ("status" in b) {
      const s = String(b.status);
      if (!["pending", "active", "suspended", "inactive", "transferred", "deceased", "archived"].includes(s))
        throw new HttpError(400, "Invalid member status.");
      set.status = s;
    }
    if ("stationId" in b)
      throw new HttpError(409, "Station changes must go through the transfer workflow.");

    if (Object.keys(set).length <= 1) throw new HttpError(400, "Nothing to update.");
    await db.update(members).set(set as never).where(eq(members.id, memberId));

    const reason = typeof b.reason === "string" && b.reason.trim() ? b.reason.trim() : undefined;
    const updatedFields = Object.keys(set).filter((k) => k !== "updatedAt");
    const statusOnly = updatedFields.length === 1 && updatedFields[0] === "status";
    const action =
      statusOnly && set.status === "suspended"
        ? "member.suspended"
        : statusOnly && m.status === "suspended" && set.status === "active"
        ? "member.reactivated"
        : statusOnly
        ? "member.status_changed"
        : "member.updated";

    await audit(user.id, orgId, action, {
      entity: "member",
      entityId: memberId,
      details: {
        fullName: [set.firstName ?? m.firstName, set.surname ?? m.surname].filter(Boolean).join(" "),
        membershipNumber: m.membershipNumber,
        fields: updatedFields,
        previousStatus: m.status,
        status: set.status ?? m.status,
        ...(reason ? { reason } : {}),
      },
    });
    await persistDb();
    const [updated] = await db.select().from(members).where(eq(members.id, memberId));
    const [stationRow] = updated
      ? await db.select({ name: pickupStations.name }).from(pickupStations).where(eq(pickupStations.id, updated.stationId))
      : [];
    return ok({
      ok: true,
      member: updated
        ? {
            ...updated,
            stationName: stationRow?.name ?? "—",
          }
        : null,
    });
  } catch (e) {
    return fail(e);
  }
}

/** Association owners/admins only: permanently delete a member and log in audit trail. */
export async function DELETE(req: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const memberId = Number((await params).id);
    if (!Number.isFinite(memberId)) throw new HttpError(400, "Invalid member id.");

    let rawBody: Record<string, unknown> = {};
    try {
      rawBody = await req.json();
    } catch {
      rawBody = {};
    }
    const orgId = qnum(req, "orgId") ?? (Number(rawBody.orgId) || 0);
    if (!orgId) throw new HttpError(400, "orgId is required.");

    await requireOrgRole(user.id, orgId, ["owner", "admin"]);
    await assertEntitled(orgId);

    const [m] = await db.select().from(members).where(and(eq(members.id, memberId), eq(members.orgId, orgId)));
    if (!m) throw new HttpError(404, "Member not found in this workspace.");

    await db.delete(members).where(and(eq(members.id, memberId), eq(members.orgId, orgId)));

    const reason = typeof rawBody.reason === "string" && rawBody.reason.trim() ? rawBody.reason.trim() : undefined;
    await audit(user.id, orgId, "member.deleted", {
      entity: "member",
      entityId: memberId,
      details: {
        fullName: [m.firstName, m.middleName, m.surname].filter(Boolean).join(" "),
        membershipNumber: m.membershipNumber,
        stationId: m.stationId,
        previousStatus: m.status,
        ...(reason ? { reason } : {}),
      },
    });
    await persistDb();
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

