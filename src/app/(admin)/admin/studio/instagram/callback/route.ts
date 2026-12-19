import { requireAdmin } from "@/lib/admin";
import { connectWithCode, InstagramError, stateValid } from "@/lib/instagram";

export const dynamic = "force-dynamic";

/**
 * GET — Instagram's OAuth redirect (the redirect URI set in the Meta app):
 * checks the state, swaps the code for a long-lived token and goes back to
 * /admin/studio with the outcome.
 */
export async function GET(request: Request) {
  const { user } = await requireAdmin();
  const url = new URL(request.url);
  const back = (outcome: string) => Response.redirect(new URL(`/admin/studio?instagram=${outcome}`, request.url), 303);
  if (url.searchParams.get("error")) return back("cancelled");
  if (!stateValid(url.searchParams.get("state"), user.id)) return back("expired");
  const code = (url.searchParams.get("code") ?? "").replace(/#_$/, "");
  if (!code || code.length > 2000) return back("failed");
  try {
    await connectWithCode(code, user.id);
    return back("connected");
  } catch (error) {
    console.error("instagram callback:", error instanceof InstagramError ? error.message : error);
    return back("failed");
  }
}
