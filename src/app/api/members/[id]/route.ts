import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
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
      if (k in b) set[k] = b[k] == null || b[k] === "" ? null : String(b[k]);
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
    await audit(user.id, orgId, "member.updated", {
      entity: "member",
      entityId: memberId,
      details: { fields: Object.keys(set).filter((k) => k !== "updatedAt"), status: set.status },
    });
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

