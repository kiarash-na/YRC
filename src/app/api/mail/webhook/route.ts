import { remindAboutEmail, verifyWebhook } from "@/lib/mail";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE = { "cache-control": "no-store" };

/**
 * POST /api/mail/webhook — Resend's `inbox.email.received` for the admin
 * mailbox (src/lib/mail.ts). Only requests signed with the secret of one of
 * our Resend webhooks count (read from Resend's API, so there is no secret
 * to configure). It sends the short "you have new email" reminder; a failed
 * reminder answers 500 so Resend retries, and a retry never sends twice.
 */
export async function POST(request: Request) {
  const payload = await request.text();
  const id = request.headers.get("svix-id") ?? request.headers.get("webhook-id");
  const timestamp = request.headers.get("svix-timestamp") ?? request.headers.get("webhook-timestamp");
  const signature = request.headers.get("svix-signature") ?? request.headers.get("webhook-signature");
  if (!id || !timestamp || !signature || payload.length > 1_000_000) {
    return Response.json({ ok: false }, { status: 400, headers: NO_STORE });
  }

  let event;
  try {
    event = await verifyWebhook(payload, { id, timestamp, signature });
  } catch (error) {
    console.error("mail webhook: could not check the signature:", error);
    return Response.json({ ok: false }, { status: 500, headers: NO_STORE });
  }
  if (!event) return Response.json({ ok: false }, { status: 401, headers: NO_STORE });

  const data = event.data ?? {};
  if (event.type !== "inbox.email.received" || !data.inbox_id || !data.thread_id || !data.email_id) {
    return Response.json({ ok: true, ignored: event.type }, { headers: NO_STORE });
  }
  if (data.email?.direction && data.email.direction !== "inbound") {
    return Response.json({ ok: true, ignored: "outbound" }, { headers: NO_STORE });
  }

  try {
    const result = await remindAboutEmail({
      inboxId: data.inbox_id,
      threadId: data.thread_id,
      emailId: data.email_id,
      origin: SITE_URL,
    });
    return Response.json({ ok: true, reminder: result }, { headers: NO_STORE });
  } catch (error) {
    console.error("mail webhook: reminder failed:", error);
    return Response.json({ ok: false }, { status: 500, headers: NO_STORE });
  }
}
