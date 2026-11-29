import { eq } from "drizzle-orm";
import { db, persistDb } from "@/db";
import {
  organizations,
  organizationSubscriptions,
  subscriptionPlans,
  membershipTransfers,
  membershipCards,
  membershipApplications,
  members,
  announcements,
  notifications,
  auditLogs,
} from "@/db/rh-schema";
import { requirePlatform, getOrgById, audit, HttpError } from "@/lib/authz";
import { fail, ok, body } from "@/lib/rh-api";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  try {
    const user = await requirePlatform("super_admin");
    const { id } = await params;
    const orgId = Number(id);
    const org = await getOrgById(orgId);
    if (!org) return fail(Object.assign(new Error("Association not found."), { status: 404 }));

    const { action, reason, planId, billingCycle } = await body<{
      action?: string; reason?: string; planId?: number; billingCycle?: "monthly" | "annual";
    }>(req);

    if (action === "suspend") {
      await db.update(organizations).set({ status: "suspended" }).where(eq(organizations.id, orgId));
      await db
        .update(organizationSubscriptions)
        .set({ status: "suspended", notes: `Suspended by platform: ${reason ?? "no reason"}` })
        .where(eq(organizationSubscriptions.orgId, orgId));
      await audit(user.id, orgId, "org.suspended", { entity: "organization", entityId: orgId, details: { reason } });
      await persistDb();
      return ok({ ok: true });
    }

    if (action === "reinstate") {
      const start = new Date().toISOString().slice(0, 10);
      const end = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      await db.update(organizations).set({ status: "active" }).where(eq(organizations.id, orgId));
      await db
        .update(organizationSubscriptions)
        .set({ status: "active", currentPeriodStart: start, currentPeriodEnd: end, notes: `Reinstated: ${reason ?? ""}` })
        .where(eq(organizationSubscriptions.orgId, orgId));
      await audit(user.id, orgId, "org.reinstated", { entity: "organization", entityId: orgId, details: { reason } });
      await persistDb();
      return ok({ ok: true });
    }

    if (action === "set_subscription") {
      if (!planId || !billingCycle) return fail(Object.assign(new Error("planId and billingCycle are required."), { status: 400 }));
      const [plan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, planId));
      if (!plan) return fail(Object.assign(new Error("Plan not found."), { status: 400 }));
      const start = new Date().toISOString().slice(0, 10);
      const end = new Date(Date.now() + (billingCycle === "annual" ? 365 : 30) * 86400000).toISOString().slice(0, 10);
      await db
        .insert(organizationSubscriptions)
        .values({
          orgId,
          planId,
          status: "active",
          billingCycle,
          currentPeriodStart: start,
          currentPeriodEnd: end,
          notes: `Set by platform admin: ${reason ?? ""}`,
        });
      await db.update(organizations).set({ status: "active" }).where(eq(organizations.id, orgId));
      await audit(user.id, orgId, "subscription.activated", {
        entity: "subscription",
        entityId: orgId,
        details: { plan: plan.code, cycle: billingCycle },
      });
      await persistDb();
      return ok({ ok: true });
    }

    return fail(Object.assign(new Error("Unknown action."), { status: 400 }));
  } catch (e) {
    return fail(e);
  }
}

/**
 * Permanently remove an association and all tenant-scoped data.
 * Super admin ONLY. Deletes dependent tables referencing pickup_stations
 * inside a transaction before removing the organization row.
 */
export async function DELETE(req: Request, { params }: Params) {
  try {
    const user = await requirePlatform("super_admin");
    const { id } = await params;
    const orgId = Number(id);
    if (!Number.isFinite(orgId) || orgId <= 0) throw new HttpError(400, "Invalid association id.");

    const org = await getOrgById(orgId);
    if (!org) throw new HttpError(404, "Association not found.");

    const reqBody = await body<{ confirm?: string }>(req).catch(() => ({} as { confirm?: string }));
    const confirm = typeof reqBody.confirm === "string" ? reqBody.confirm.trim().toLowerCase() : "";
    if (confirm !== org.name.trim().toLowerCase() && confirm !== org.slug.trim().toLowerCase()) {
      throw new HttpError(400, `Type "${org.name}" or "${org.slug}" to confirm permanent deletion.`);
    }

    await db.transaction(async (tx) => {
      await tx.delete(membershipTransfers).where(eq(membershipTransfers.orgId, orgId));
      await tx.delete(membershipCards).where(eq(membershipCards.orgId, orgId));
      await tx.delete(membershipApplications).where(eq(membershipApplications.orgId, orgId));
      await tx.delete(members).where(eq(members.orgId, orgId));
      await tx.delete(announcements).where(eq(announcements.orgId, orgId));
      await tx.delete(notifications).where(eq(notifications.orgId, orgId));
      await tx.delete(auditLogs).where(eq(auditLogs.orgId, orgId));
      await tx.delete(organizations).where(eq(organizations.id, orgId));
    });

    await audit(user.id, null, "org.deleted", {
      entity: "organization",
      entityId: orgId,
      details: { name: org.name, slug: org.slug, code: org.code },
    });
    await persistDb();

    return ok({ ok: true, deletedOrgId: orgId });
  } catch (e) {
    return fail(e);
  }
}
