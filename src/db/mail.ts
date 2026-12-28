import { onlyAdmin, onlyServer, type Admin, type Server } from "./access";
import { all, batch, first, sql } from "./client";
import { dbTime } from "./time";

/** Newsletter addresses, the settings of the mailboxes, and mails that stayed here. */

export interface SubscriberRow {
  email: string;
  first_name: string;
  source: string;
  created_at: string;
}

/**
 * From the form on the site. Anybody can type any address there, so for a
 * known one only an empty first name is filled in.
 */
export async function subscribe(as: Server, email: string, firstName: string): Promise<void> {
  onlyServer(as);
  await batch(
    sql(
      `INSERT INTO newsletter_subscribers (email, first_name, source) VALUES (?1, ?2, 'website')
       ON CONFLICT (email) DO UPDATE SET first_name = excluded.first_name WHERE newsletter_subscribers.first_name = ''`,
      [email.trim().toLowerCase(), firstName],
    ),
  );
}

/** By an admin. A known address keeps its row. */
export async function addSubscriber(as: Admin | Server, email: string, firstName: string): Promise<void> {
  onlyAdmin(as);
  await batch(
    sql(`INSERT INTO newsletter_subscribers (email, first_name, source) VALUES (?1, ?2, 'admin') ON CONFLICT (email) DO NOTHING`, [
      email.trim().toLowerCase(),
      firstName,
    ]),
  );
}

export async function removeSubscriber(as: Admin | Server, email: string): Promise<void> {
  onlyAdmin(as);
  await batch(sql(`DELETE FROM newsletter_subscribers WHERE email = ?1`, [email.trim().toLowerCase()]));
}

export async function subscribers(as: Admin | Server, limit = 500): Promise<SubscriberRow[]> {
  onlyAdmin(as);
  return all(`SELECT email, first_name, source, created_at FROM newsletter_subscribers ORDER BY created_at DESC, id LIMIT ?1`, [limit]);
}

export async function subscriberCount(as: Admin | Server): Promise<number> {
  onlyAdmin(as);
  return (await first<{ n: number }>(`SELECT count(*) AS n FROM newsletter_subscribers`))!.n;
}

/** The row of one address, for the member's own copy of their data. */
export async function subscriberByEmail(as: Server, email: string): Promise<SubscriberRow | null> {
  onlyServer(as);
  return first(`SELECT email, first_name, source, created_at FROM newsletter_subscribers WHERE email = ?1`, [email.trim().toLowerCase()]);
}

export interface MailSettingsRow {
  inbox: string;
  notify_email: string | null;
  signature: string | null;
}

export async function mailSettings(as: Admin | Server): Promise<MailSettingsRow[]> {
  onlyAdmin(as);
  return all(`SELECT inbox, notify_email, signature FROM mail_settings`);
}

export async function saveMailSetting(as: Admin | Server, inbox: string, column: "notify_email" | "signature", value: string | null, userId: string): Promise<void> {
  onlyAdmin(as);
  await batch(
    sql(
      `INSERT INTO mail_settings (inbox, ${column}, updated_by) VALUES (?1, ?2, (SELECT id FROM "user" WHERE id = ?3))
       ON CONFLICT (inbox) DO UPDATE SET ${column} = excluded.${column}, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [inbox, value, as.id ?? userId],
    ),
  );
}

/** Notes that the reminder about a received mail goes out. False when it already did. */
export async function claimNotification(as: Server, emailId: string, inbox: string): Promise<boolean> {
  onlyServer(as);
  const [made] = await batch(
    sql(`INSERT INTO mail_notifications (email_id, inbox) VALUES (?1, ?2) ON CONFLICT DO NOTHING RETURNING email_id`, [emailId, inbox]),
  );
  return made.length > 0;
}

/** It didn't go out after all, so the next try may. */
export async function releaseNotification(as: Server, emailId: string): Promise<void> {
  onlyServer(as);
  await batch(sql(`DELETE FROM mail_notifications WHERE email_id = ?1`, [emailId]));
}

/** They are for looking at, not for keeping: a week is enough. */
export async function dropOldMails(as: Server, now = new Date()): Promise<void> {
  onlyServer(as);
  await batch(sql(`DELETE FROM mail_outbox WHERE created_at < ?1`, [dbTime(new Date(now.getTime() - 7 * 86_400_000))]));
}

export interface OutboxRow {
  id: string;
  kind: string;
  recipients: string[];
  subject: string;
  message: unknown;
  created_at: string;
}

/** Instead of sending. Nothing ever sends these later. */
export async function keepMails(as: Server, mails: readonly { kind: string; recipients: readonly string[]; subject: string; message: unknown }[]): Promise<void> {
  onlyServer(as);
  if (!mails.length) return;
  await batch(
    ...mails.map((mail) =>
      sql(`INSERT INTO mail_outbox (kind, recipients, subject, message) VALUES (?1, ?2, ?3, ?4)`, [
        mail.kind,
        JSON.stringify(mail.recipients),
        mail.subject,
        JSON.stringify(mail.message),
      ]),
    ),
  );
}

export async function outbox(as: Server, limit = 100): Promise<OutboxRow[]> {
  onlyServer(as);
  const rows = await all<Omit<OutboxRow, "recipients" | "message"> & { recipients: string; message: string }>(
    `SELECT * FROM mail_outbox ORDER BY created_at DESC, id LIMIT ?1`,
    [limit],
  );
  return rows.map((row) => ({ ...row, recipients: JSON.parse(row.recipients) as string[], message: JSON.parse(row.message) as unknown }));
}
