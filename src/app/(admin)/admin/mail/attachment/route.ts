import { requireAdmin } from "@/lib/admin";
import { MailError, mailService } from "@/lib/mail";

export const dynamic = "force-dynamic";

const ID = /^[\w-]{1,100}$/;

/**
 * GET /admin/mail/attachment?email=…&id=… — an email attachment: sends the
 * admin on to Resend's short-lived signed download link.
 */
export async function GET(request: Request) {
  await requireAdmin();
  const url = new URL(request.url);
  const email = url.searchParams.get("email") ?? "";
  const id = url.searchParams.get("id") ?? "";
  if (!ID.test(email) || !ID.test(id)) return new Response("Not found", { status: 404 });
  try {
    const target = await (await mailService()).attachmentUrl(email, id);
    return Response.redirect(target, 302);
  } catch (error) {
    if (!(error instanceof MailError)) console.error("Mail attachment:", error);
    return new Response("That attachment can't be downloaded right now.", { status: 404 });
  }
}
