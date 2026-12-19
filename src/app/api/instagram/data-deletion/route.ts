import { randomBytes } from "node:crypto";

import { forgetAccount, parseSignedRequest } from "@/lib/instagram";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * POST — Meta's "Data deletion request URL". The site keeps only the
 * connection itself (account id, username, token), so it is deleted at once
 * and Meta gets the confirmation it expects.
 */
export async function POST(request: Request) {
  const body = await request.formData().catch(() => null);
  const payload = parseSignedRequest(body?.get("signed_request")?.toString());
  if (!payload) return Response.json({ error: "Bad signature" }, { status: 400 });
  await forgetAccount(payload.user_id);
  const code = randomBytes(8).toString("hex");
  return Response.json({ url: `${SITE_URL}/terms#privacy`, confirmation_code: code });
}
