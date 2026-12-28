import { Resend } from "resend";

import { SERVER } from "@/db/access";
import { keepMails } from "@/db/mail";
import { switchesOn } from "@/db/switches";

/**
 * The only way to Resend. Every call of the package goes through
 * `fetchRequest`, and that asks the switches (src/db/switches.ts) first:
 *
 * - `mail`: mails to people. Off: they are kept in the outbox and count as
 *   sent, so nothing sends them later.
 * - `resend_writes`: everything else that changes something at Resend. A
 *   broadcast goes to everybody, so sending one needs both.
 * - Reading needs one of the two. With both off no request leaves the Worker.
 */

type Kind = "mail" | "broadcast" | "write" | "read";

export function resendCall(method: string, path: string): Kind {
  const [route] = path.split("?");
  if (method === "GET") return "read";
  if (method === "POST") {
    if (route === "/emails" || route === "/emails/batch") return "mail";
    if (/^\/broadcasts\/[^/]+\/send$/.test(route)) return "broadcast";
    // Mails out of a mailbox: a draft and sending it, an answer, a forward.
    if (/^\/inboxes\/.+\/(drafts(\/[^/]+\/send)?|reply|forward)$/.test(route)) return "mail";
  }
  // Tidies up after a draft that couldn't be sent.
  if (method === "DELETE" && /^\/inboxes\/.+\/drafts\/[^/]+$/.test(route)) return "mail";
  return "write";
}

type Answer<T> = Awaited<ReturnType<typeof Resend.prototype.fetchRequest<T>>>;

const refused = <T>(message: string): Answer<T> =>
  ({ data: null, error: { name: "validation_error", statusCode: null, message }, headers: null }) as Answer<T>;

interface RawMail {
  to?: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject?: string;
}

/** `kind` names the mail in the outbox. */
async function keep(kind: string, path: string, body: unknown): Promise<unknown> {
  const mails = (Array.isArray(body) ? body : [body]) as RawMail[];
  await keepMails(
    SERVER,
    mails.map((message) => ({
      kind,
      recipients: [message.to, message.cc, message.bcc].flat().filter((address): address is string => Boolean(address)),
      subject: message.subject ?? "",
      message: { path, ...message },
    })),
  );
  const made = mails.map(() => ({ id: `outbox-${crypto.randomUUID()}` }));
  return Array.isArray(body) ? { data: made } : made[0];
}

class SwitchedResend extends Resend {
  constructor(
    key: string | undefined,
    private readonly kind: string,
  ) {
    super(key ?? "not-set");
    this.hasKey = Boolean(key);
  }
  private readonly hasKey: boolean;

  override async fetchRequest<T>(path: string, options: RequestInit = {}): Promise<Answer<T>> {
    const on = await switchesOn(SERVER);
    const call = resendCall((options.method ?? "GET").toUpperCase(), path);
    const mail = on.includes("mail");
    const writes = on.includes("resend_writes");
    if (call === "mail" && !mail) {
      // The second half of a mailbox mail (send, tidy up) has no text of its own.
      const body = typeof options.body === "string" ? (JSON.parse(options.body) as unknown) : undefined;
      const text = body && Object.keys(body).length > 0;
      const data = text ? await keep(this.kind, path, body) : { id: `outbox-${crypto.randomUUID()}` };
      return { data, error: null, headers: {} } as Answer<T>;
    }
    if (call === "write" && !writes) return refused("Changes at Resend are switched off.");
    if (call === "broadcast" && !(writes && mail)) return refused("Sending newsletters is switched off.");
    if (call === "read" && !mail && !writes) return refused("Resend is switched off.");
    if (!this.hasKey) return refused("RESEND_API_KEY is not set on the server.");
    return super.fetchRequest<T>(path, options);
  }
}

/** `kind` names these mails in the outbox while `mail` is off. */
export const resend = (kind: string): Resend => new SwitchedResend(process.env.RESEND_API_KEY, kind);

/** Whether a mail would be sent or kept. False only when it is switched on and the key is missing. */
export async function mailWorks(): Promise<boolean> {
  return Boolean(process.env.RESEND_API_KEY) || !(await switchesOn(SERVER)).includes("mail");
}
