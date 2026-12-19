import { forgetAccount, parseSignedRequest } from "@/lib/instagram";

export const dynamic = "force-dynamic";

/**
 * POST — Meta's "Deauthorize callback URL": the account removed the app, so
 * the stored token is dropped. The body is a form with a `signed_request`
 * signed with the app secret (src/lib/instagram.ts).
 */
export async function POST(request: Request) {
  const body = await request.formData().catch(() => null);
  const payload = parseSignedRequest(body?.get("signed_request")?.toString());
  if (!payload) return new Response("Bad signature", { status: 400 });
  await forgetAccount(payload.user_id);
  return new Response(null, { status: 200 });
}
