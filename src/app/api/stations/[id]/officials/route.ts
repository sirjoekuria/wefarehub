import { and, eq, asc } from "drizzle-orm";
import { db } from "@/db";
import { stationOfficials, users, pickupStations, members } from "@/db/rh-schema";
import { requireUser, requireAccess, assertStation, HttpError } from "@/lib/authz";
import { fail, ok, qnum } from "@/lib/rh-api";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** Returns active officials for a specific station, scoped to the caller's org. */
export async function GET(req: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const orgId = qnum(req, "orgId");
    if (!orgId) throw new HttpError(400, "orgId is required.");

    const stationId = Number((await params).id);
    if (!Number.isFinite(stationId)) throw new HttpError(400, "Invalid station id.");

    const access = await requireAccess(user.id, orgId);
    // assertStation verifies station belongs to this org AND scopes chairpersons to their station
    await assertStation(access, stationId);

    const canViewSensitive =
      access.orgRole === "owner" ||
      access.orgRole === "admin" ||
      access.orgRole === "secretary" ||
      access.chairStationId === stationId;

    const rows = await db
      .select({
        id: stationOfficials.id,
        userId: stationOfficials.userId,
        role: stationOfficials.role,
        status: stationOfficials.status,
        note: stationOfficials.note,
        appointedAt: stationOfficials.appointedAt,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
      })
      .from(stationOfficials)
      .innerJoin(users, eq(stationOfficials.userId, users.id))
      .innerJoin(pickupStations, eq(stationOfficials.stationId, pickupStations.id))
      .where(
        and(
          eq(stationOfficials.stationId, stationId),
          eq(stationOfficials.status, "active"),
          eq(pickupStations.orgId, orgId),
        ),
      )
      .orderBy(asc(stationOfficials.role), asc(users.fullName));

    // Enrich with matching station member record (photoUrl, area, nationalId) when available
    const stationMembers = rows.length
      ? await db
          .select({
            phone: members.phone,
            email: members.email,
            photoUrl: members.photoUrl,
            area: members.area,
            nationalId: members.nationalId,
            idNumber: members.idNumber,
          })
          .from(members)
          .where(and(eq(members.orgId, orgId), eq(members.stationId, stationId)))
      : [];

    const byPhone = new Map<string, (typeof stationMembers)[number]>();
    const byEmail = new Map<string, (typeof stationMembers)[number]>();
    for (const m of stationMembers) {
      if (m.phone) byPhone.set(m.phone.trim(), m);
      if (m.email) byEmail.set(m.email.trim().toLowerCase(), m);
    }

    const enriched = rows.map((r) => {
      const match =
        (r.phone ? byPhone.get(r.phone.trim()) : undefined) ??
        (r.email ? byEmail.get(r.email.trim().toLowerCase()) : undefined);
      return {
        ...r,
        avatarUrl: match?.photoUrl ?? r.avatarUrl ?? null,
        residentialArea: match?.area ?? null,
        nationalId: canViewSensitive ? (match?.nationalId ?? match?.idNumber ?? null) : null,
      };
    });

    return ok(enriched);
  } catch (e) {
    return fail(e);
  }
}
