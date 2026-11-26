import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { members } from "@/db/rh-schema";
import { requireUser, requireAccess, assertStation, HttpError } from "@/lib/authz";
import { fail, ok, qnum, query } from "@/lib/rh-api";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const PAGE_SIZE_DEFAULT = 24;
const PAGE_SIZE_MAX = 100;

/**
 * Returns paginated, searchable, case-insensitively sorted member cards for a specific station.
 * Security: station must belong to orgId; chairpersons are scoped to their station.
 */
export async function GET(req: Request, { params }: Params) {
  try {
    const user = await requireUser();
    const orgId = qnum(req, "orgId");
    if (!orgId) throw new HttpError(400, "orgId is required.");

    const stationId = Number((await params).id);
    if (!Number.isFinite(stationId)) throw new HttpError(400, "Invalid station id.");

    const access = await requireAccess(user.id, orgId);
    // Verifies station belongs to this org; chairpersons must own the station.
    await assertStation(access, stationId);

    // Pagination
    const pageRaw = qnum(req, "page") ?? 1;
    const page = Math.max(1, pageRaw);
    const pageSizeRaw = qnum(req, "pageSize") ?? PAGE_SIZE_DEFAULT;
    const pageSize = Math.min(Math.max(1, pageSizeRaw), PAGE_SIZE_MAX);
    const offset = (page - 1) * pageSize;

    // Sorting
    const sort = query(req, "sort"); // "asc" (default) or "desc"
    const sortOrder = sort === "desc" ? "desc" : "asc";

    // Build conditions — always scoped to this station + org
    const conds: SQL[] = [
      eq(members.stationId, stationId),
      eq(members.orgId, orgId),
    ];

    const q = query(req, "q");
    if (q && q.trim()) {
      const term = q.trim();
      conds.push(
        or(
          ilike(members.firstName, `%${term}%`),
          ilike(members.middleName, `%${term}%`),
          ilike(members.surname, `%${term}%`),
          ilike(members.phone, `%${term}%`),
          ilike(members.membershipNumber, `%${term}%`),
          ilike(members.existingQrId, `%${term}%`),
        ) as SQL,
      );
    }

    const statusFilter = query(req, "status");
    if (statusFilter && statusFilter !== "all") {
      conds.push(
        eq(
          members.status,
          statusFilter as "pending" | "active" | "suspended" | "inactive" | "transferred" | "deceased" | "archived",
        ),
      );
    }

    const where = conds.length === 1 ? conds[0] : and(...conds);

    // Count total matching records for pagination
    const [countRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(members)
      .where(where);
    const total = Number(countRow?.n ?? 0);

    // Case-insensitive full-name sorting (firstName, surname) consistent across pagination
    const dir = sortOrder === "asc" ? asc : desc;
    const sortFirst = dir(sql`lower(${members.firstName})`);
    const sortLast = dir(sql`lower(${members.surname})`);
    const sortId = dir(members.id);

    const rows = await db
      .select({
        id: members.id,
        firstName: members.firstName,
        middleName: members.middleName,
        surname: members.surname,
        membershipNumber: members.membershipNumber,
        existingQrId: members.existingQrId,
        photoUrl: members.photoUrl,
        status: members.status,
        phone: members.phone,
        registrationDate: members.registrationDate,
        stationId: members.stationId,
      })
      .from(members)
      .where(where)
      .orderBy(sortFirst, sortLast, sortId)
      .limit(pageSize)
      .offset(offset);

    return ok({
      items: rows,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    });
  } catch (e) {
    return fail(e);
  }
}
