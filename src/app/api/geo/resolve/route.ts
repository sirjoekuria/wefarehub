import { requireUser, HttpError } from "@/lib/authz";
import { body, fail, ok } from "@/lib/rh-api";
import { resolveMapUrl } from "@/lib/geo-resolve";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    await requireUser();
    const { url } = await body<{ url?: string }>(req);
    if (!url || typeof url !== "string" || !url.trim()) {
      throw new HttpError(400, "url is required.");
    }
    const result = await resolveMapUrl(url);
    return ok(result);
  } catch (e) {
    return fail(e);
  }
}
