import { and, eq } from "drizzle-orm";
import { db, persistDb } from "@/db";
import { pickupStations, stationOfficials, members } from "@/db/rh-schema";
import { requireUser, requireOrgRole, assertEntitled, assertStation, audit, HttpError } from "@/lib/authz";
import { fail, ok, qnum, body, orgIdOf } from "@/lib/rh-api";
import { isLocationUrl, parseCoordsFromInput } from "@/lib/geo";
import { resolveMapUrl } from "@/lib/geo-resolve";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * Association officials only. Chairpersons intentionally cannot modify
 * stations (assignment, officials, archiving) — by design.
 */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const orgId = await orgIdOf(req);
    const stationId = Number((await params).id);
    if (!orgId) throw new HttpError(400, "orgId is required.");
    const access = await requireOrgRole(user.id, orgId, ["owner", "admin"]);
    await db.execute(sql`ALTER TABLE pickup_stations ADD COLUMN IF NOT EXISTS latitude double precision`);
    await db.execute(sql`ALTER TABLE pickup_stations ADD COLUMN IF NOT EXISTS longitude double precision`);
    await db.execute(sql`ALTER TABLE pickup_stations ADD COLUMN IF NOT EXISTS location_url text`);
    const station = await assertStation(access, stationId);
    await assertEntitled(orgId);

    const b = await body<Record<string, unknown>>(req);
    const set: Record<string, unknown> = {};
    if (typeof b.name === "string" && b.name.trim()) set.name = b.name.trim();
    if (typeof b.code === "string" && b.code.trim()) {
      const dup = await db.select().from(pickupStations).where(and(eq(pickupStations.orgId, orgId), eq(pickupStations.code, b.code.trim()), sql_ne(stationId)));
      if (dup.length > 0) throw new HttpError(409, `Station code ${b.code} is already in use.`);
      set.code = b.code.trim();
    }
    if ("location" in b) set.location = b.location ? String(b.location).trim() : null;
    if ("locationUrl" in b) {
      set.locationUrl = b.locationUrl && String(b.locationUrl).trim() ? String(b.locationUrl).trim() : null;
    } else if (typeof b.location === "string" && isLocationUrl(b.location)) {
      set.locationUrl = b.location.trim();
    }

    if ("latitude" in b || "longitude" in b) {
      const rawLat = b.latitude;
      const rawLng = b.longitude;
      let lat = rawLat === undefined || rawLat === null || rawLat === "" ? null : Number(rawLat);
      let lng = rawLng === undefined || rawLng === null || rawLng === "" ? null : Number(rawLng);
      if (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) {
        throw new HttpError(400, "Latitude must be between -90 and 90.");
      }
      if (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180)) {
        throw new HttpError(400, "Longitude must be between -180 and 180.");
      }
      if ((lat === null) !== (lng === null)) {
        throw new HttpError(400, "Provide both latitude and longitude, or leave both blank.");
      }
      const urlCandidate = (set.locationUrl as string | null | undefined) ?? null;
      if (lat === null && lng === null && urlCandidate) {
        const direct = parseCoordsFromInput(urlCandidate);
        if (direct) {
          lat = direct.lat;
          lng = direct.lng;
        } else {
          const resolved = await resolveMapUrl(urlCandidate);
          if (resolved.coords) {
            lat = resolved.coords.lat;
            lng = resolved.coords.lng;
          }
        }
      }
      set.latitude = lat !== null ? Number(lat.toFixed(6)) : null;
      set.longitude = lng !== null ? Number(lng.toFixed(6)) : null;
    }
    if ("description" in b) set.description = b.description ? String(b.description) : null;
    if (b.isArchived === true && !station.isArchived) {
      const [c] = await db.select({ n: sql_count() }).from(members).where(eq(members.stationId, stationId));
      if (Number(c?.n ?? 0) > 0) throw new HttpError(409, "Transfer or remove members before archiving this station.");
      set.isArchived = true;
    }

    if (Object.keys(set).length > 0)
      await db.update(pickupStations).set(set as never).where(eq(pickupStations.id, stationId));

    // officials: set a userId (0/null = remove)
    const officialUpdates: { role: "chairperson" | "secretary" | "deputy_chairperson"; userId: number | null }[] = [];
    for (const role of ["chairperson", "secretary", "deputy_chairperson"] as const) {
      const key = `${role}UserId`;
      if (key in b) {
        const v = b[key];
        officialUpdates.push({ role, userId: v == null || Number(v) === 0 ? null : Number(v) });
      }
    }
    for (const u of officialUpdates) {
      await db.transaction(async (tx) => {
        await tx.update(stationOfficials).set({ status: "inactive" }).where(and(eq(stationOfficials.stationId, stationId), eq(stationOfficials.role, u.role), eq(stationOfficials.status, "active")));
        if (u.userId != null) {
          // a user can only be active chairperson of one station at a time
          if (u.role === "chairperson") {
            const other = await tx
              .select()
              .from(stationOfficials)
              .where(and(eq(stationOfficials.userId, u.userId), eq(stationOfficials.role, "chairperson"), eq(stationOfficials.status, "active")));
            for (const o of other)
              await tx.update(stationOfficials).set({ status: "inactive" }).where(eq(stationOfficials.id, o.id));
          }
          const existing = await tx.select().from(stationOfficials).where(and(eq(stationOfficials.stationId, stationId), eq(stationOfficials.userId, u.userId), eq(stationOfficials.role, u.role)));
          if (existing.length > 0) {
            await tx.update(stationOfficials).set({ status: "active" }).where(eq(stationOfficials.id, existing[0].id));
          } else {
            await tx.insert(stationOfficials).values({ stationId, userId: u.userId, role: u.role, status: "active" });
          }
        }
      });
      await audit(user.id, orgId, "station.official_changed", {
        entity: "station",
        entityId: stationId,
        details: { role: u.role, userId: u.userId },
      });
    }

    if (Object.keys(set).length > 0)
      await audit(user.id, orgId, "station.updated", { entity: "station", entityId: stationId, details: { fields: Object.keys(set) } });
    await persistDb();
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

// tiny helpers to keep drizzle operators inline
import { sql } from "drizzle-orm";
function sql_ne(id: number) {
  return sql`${pickupStations.id} != ${id}`;
}
function sql_count() {
  return sql`count(*)::int`;
}
