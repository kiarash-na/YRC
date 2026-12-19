import { requireAdmin } from "@/lib/admin";
import { authorizeUrl, connectState, instagramConfigured } from "@/lib/instagram";

export const dynamic = "force-dynamic";

/** GET — sends the admin to Instagram's consent screen (src/lib/instagram.ts). */
export async function GET(request: Request) {
  const { user } = await requireAdmin();
  if (!instagramConfigured()) {
    return Response.redirect(new URL("/admin/studio?instagram=not-configured", request.url), 303);
  }
  return Response.redirect(authorizeUrl(connectState(user.id)), 303);
}
