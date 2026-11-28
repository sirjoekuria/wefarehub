import { and, eq } from "drizzle-orm";
import { db, persistDb } from "@/db";
import { users, organizationMemberships, stationOfficials, pickupStations, organizations } from "@/db/rh-schema";
import { requireUser, HttpError } from "@/lib/authz";
import { fail, ok, body } from "@/lib/rh-api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const [mems, chairs] = await Promise.all([
      db
        .select({
          orgId: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
          role: organizationMemberships.role,
        })
        .from(organizationMemberships)
        .innerJoin(organizations, eq(organizationMemberships.orgId, organizations.id))
        .where(eq(organizationMemberships.userId, user.id)),
      db
        .select({
          stationId: pickupStations.id,
          stationName: pickupStations.name,
          orgId: organizations.id,
          orgName: organizations.name,
          orgSlug: organizations.slug,
        })
        .from(stationOfficials)
        .innerJoin(pickupStations, eq(stationOfficials.stationId, pickupStations.id))
        .innerJoin(organizations, eq(pickupStations.orgId, organizations.id))
        .where(
          and(
            eq(stationOfficials.userId, user.id),
            eq(stationOfficials.role, "chairperson"),
            eq(stationOfficials.status, "active"),
          ),
        ),
    ]);
    return ok({
      user: { id: user.id, email: user.email, fullName: user.fullName, platformRole: user.platformRole },
      orgs: mems,
      chairStations: chairs,
    });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser();
    const b = await body<{ avatarUrl?: string | null }>(req);
    let nextAvatar: string | null = null;
    if (b.avatarUrl != null && String(b.avatarUrl).trim() !== "") {
      const val = String(b.avatarUrl).trim();
      if (!val.startsWith("data:image/")) {
        throw new HttpError(400, "Please upload a valid image file.");
      }
      if (val.length > 3_500_000) {
        throw new HttpError(400, "Profile photo is too large (maximum 2.5 MB).");
      }
      nextAvatar = val;
    }

    await db.update(users).set({ avatarUrl: nextAvatar }).where(eq(users.id, user.id));
    await persistDb();
    return ok({ avatarUrl: nextAvatar });
  } catch (e) {
    return fail(e);
  }
}
