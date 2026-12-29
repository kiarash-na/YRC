import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SERVER, type Admin } from "@/db/access";
import { addSeat, seats } from "@/db/members";
import { saveInstagramConnection } from "@/db/studio";
import { outbox } from "@/db/mail";
import { setSwitch } from "@/db/switches";
import { AGENT_TOOLS } from "@/lib/agent/tools";

import { addEvent, addMember, query, withDatabase } from "../helpers/db";

/**
 * The Agent's other tools: admin seats, the newsletter, the mailboxes, the
 * journal, designs and Instagram, on a real D1. Resend, ImageKit and
 * Instagram are answered here; the mail tools use the invented mailbox.
 */

const e2e = vi.hoisted(() => ({ on: false }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/e2e", async (original) => ({ ...(await original<object>()), isE2ERequest: async () => e2e.on }));
vi.mock("@/lib/studio/render", () => ({ renderDesignPng: async () => Buffer.from("png") }));
vi.mock("@/lib/agent/media-check", () => ({ missingMedia: async () => [] }));

withDatabase();

let admin: Admin;
let calls: string[] = [];
const run = async (name: string, input: Record<string, unknown> = {}, seatId = "none") =>
  JSON.parse(JSON.stringify(await AGENT_TOOLS.get(name)!.run(input, { seatId, admin })));

/** What the services answer, by the end of the address. */
function answer(method: string, url: URL): unknown {
  const at = `${method} ${url.pathname}`;
  if (at.endsWith("GET /segments")) return { data: [{ id: "seg", name: "YRC Newsletter" }] };
  if (at.endsWith("GET /domains")) return { data: [{ id: "d", name: "mail.example.test", status: "verified" }] };
  if (/GET .*\/contacts$/.test(at)) return { data: [{ id: "c", email: "known@example.test", unsubscribed: true }], has_more: false };
  if (at.endsWith("GET /broadcasts")) return { data: [{ id: "b1", name: "March", status: "sent" }], has_more: false };
  if (/GET \/broadcasts\/\w+$/.test(at)) return { id: "b1", name: "March", status: "draft", subject: "Hello", html: "<p>x</p>" };
  if (/metrics/.test(at)) return { start_date: "2026-12-01", end_date: "2026-12-08", totals: { sent: 3 } };
  if (at.endsWith("GET /emails")) return { data: [{ id: "e1", to: ["a@example.test"], subject: "Hi", last_event: "delivered" }], has_more: false };
  if (url.hostname.includes("imagekit")) return { filePath: "/YRC/Studio/2026-12/design.png", fileId: "f" };
  if (at.endsWith("/media")) return { id: "container" };
  if (at.endsWith("/media_publish")) return { id: "media-1" };
  if (at.endsWith("/container")) return { status_code: "FINISHED" };
  if (at.endsWith("/media-1")) return { permalink: "https://example.test/p/1" };
  return { id: "new" };
}

beforeEach(async () => {
  calls = [];
  e2e.on = false;
  admin = { kind: "admin", id: await addMember("Admin") };
  process.env.RESEND_API_KEY = "re_test";
  process.env.IMAGEKIT_PRIVATE_KEY = "private_test";
  for (const key of ["mail", "resend_writes", "imagekit_writes"] as const) await setSwitch(SERVER, key, true);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    calls.push(`${method} ${url.pathname}`);
    return Response.json(answer(method, url));
  });
});
afterEach(() => {
  delete process.env.RESEND_API_KEY;
  delete process.env.IMAGEKIT_PRIVATE_KEY;
  vi.unstubAllGlobals();
});

describe("admin seats and numbers", () => {
  it("lists, gives and takes a seat, never the admin's own", async () => {
    await addSeat(admin, "own@example.test");
    const own = (await seats(admin))[0].id;
    await run("add_admin", { email: "Second@Example.test" });
    expect((await run("list_admins")).map((seat: { email: string }) => seat.email)).toEqual(["own@example.test", "second@example.test"]);
    await expect(run("remove_admin", { email: "own@example.test" }, own)).rejects.toThrow("your own seat");
    await run("remove_admin", { email: "second@example.test" }, own);
    expect(await run("list_admins")).toHaveLength(1);
    await expect(run("add_admin", { email: "nobody" })).rejects.toThrow("Invalid email");
  });

  it("get_community_stats: the sums and the leaderboard", async () => {
    const stats = await run("get_community_stats");
    expect(JSON.stringify(stats)).toContain("leaderboard");
  });
});

describe("newsletter", () => {
  it("adds, lists, syncs, unsubscribes and removes people", async () => {
    await run("add_subscriber", { email: "Known@example.test", first_name: "Kim" });
    await query(`INSERT INTO newsletter_subscribers (email, first_name, source) VALUES ('later@example.test', 'Lou', 'website')`);
    const list = await run("list_subscribers");
    expect(list.notSynced).toBe(1);
    expect(list.subscribers.find((row: { email: string }) => row.email === "known@example.test")).toMatchObject({ firstName: "Kim", source: "admin", inResend: true, unsubscribed: true });
    expect(await run("sync_subscribers")).toMatchObject({ added: 1, failed: [] });
    expect(await run("set_subscriber_unsubscribed", { email: "known@example.test", unsubscribed: true })).toEqual({ email: "known@example.test", unsubscribed: true });
    expect(await run("remove_subscriber", { email: "later@example.test" })).toMatchObject({ removedFromResend: true });
    expect((await run("newsletter_overview")).subscribersInDatabase).toBe(1);
    expect(calls).toContain("DELETE /contacts/later@example.test");
  });

  it("reads and sends broadcasts and single mails", async () => {
    expect((await run("list_broadcasts"))[0]).toMatchObject({ id: "b1", status: "sent" });
    expect(await run("get_broadcast", { id: "b1" })).toMatchObject({ subject: "Hello" });
    expect((await run("list_recent_emails"))[0]).toMatchObject({ lastEvent: "delivered" });
    expect(await run("get_email_metrics")).toMatchObject({ totals: { sent: 3 } });
    expect(await run("create_broadcast_draft", { subject: "News", body: "Hello", html: "<p>Hello</p>" })).toMatchObject({ status: "draft" });
    expect(await run("send_broadcast", { id: "b1" })).toMatchObject({ status: "sending" });
    await run("send_email", { to: "a@example.test", subject: "Hi", body: "Hello", html: "<p>Hello</p>" });
    expect(calls).toEqual(expect.arrayContaining(["POST /broadcasts", "POST /broadcasts/b1/send", "POST /emails"]));
  });

  it("sends nothing while the switches are off", async () => {
    await setSwitch(SERVER, "mail", false);
    await setSwitch(SERVER, "resend_writes", false);
    await run("send_broadcast", { id: "b1" }).catch(() => {});
    await query(`INSERT INTO newsletter_subscribers (email) VALUES ('off@example.test')`);
    await expect(run("remove_subscriber", { email: "off@example.test" })).rejects.toThrow("Removed from our database, but not at Resend: Changes at Resend are switched off.");
    expect(await query(`SELECT 1 FROM newsletter_subscribers WHERE email = 'off@example.test'`)).toEqual([]);
    await run("send_email", { to: "kept@example.test", subject: "Hi", body: "Hello", html: "<p>Hello</p>" });
    expect(calls).toEqual([]);
    expect((await outbox(SERVER)).map((row) => row.recipients[0])).toContain("kept@example.test");
  });
});

describe("mailboxes", () => {
  it("lists, reads, writes, replies, forwards and files", async () => {
    e2e.on = true;
    const mailbox = "info@yasrise.run";
    const id = (await run("list_mail", { mailbox })).lists[0].conversations[0].thread_id;
    expect(JSON.stringify(await run("read_mail_thread", { mailbox, thread_id: id }))).toContain("inbound");
    expect(await run("reply_mail", { mailbox, thread_id: id, body: "Thanks" })).toBeTruthy();
    expect(await run("forward_mail", { mailbox, thread_id: id, to: ["b@example.test"] })).toBeTruthy();
    expect(await run("send_mail", { from_mailbox: mailbox, to: ["b@example.test"], subject: "Hi", body: "Hello" })).toBeTruthy();
    await run("file_mail_thread", { mailbox, thread_id: id, folder: "archive" });
    const left = (await run("list_mail", { mailbox })).lists[0].conversations;
    expect(left.map((entry: { thread_id: string }) => entry.thread_id)).not.toContain(id);
    expect(calls).toEqual([]);
  });
});

describe("journal, designs, Instagram", () => {
  it("saves a draft, finds it, and publishes it", async () => {
    await addEvent(5, { slug: "invented-run" });
    const draft = await run("save_journal_post", { title: "A first post", excerpt: "Short.", body: "Some text.", event: "invented-run" });
    expect(draft).toMatchObject({ slug: "a-first-post", status: "draft" });
    expect((await run("list_journal_posts", { status: "published" })).posts).toEqual([]);
    expect(await run("get_journal_post", { slug: "a-first-post" })).toMatchObject({ body: "Some text." });
    await expect(AGENT_TOOLS.get("save_journal_post")!.prepare!({ title: "A first post", body: "x", excerpt: "x" }, { seatId: "none", admin })).rejects.toThrow("already exists");
    expect(await run("save_journal_post", { id: draft.id, status: "published" })).toMatchObject({ public_url: "/journal/a-first-post" });
  });

  it("saves a design and posts it to the connected account", async () => {
    const design = await run("save_design", { template: "announcement", format: "square", title: "Trail\nSeason", caption: "Come along" });
    expect(design.image_path).toBe("/YRC/Studio/2026-12/design.png");
    expect(await run("list_designs")).toMatchObject({ instagram: "not connected", designs: [{ on_instagram: false }] });
    const post = { design_id: design.id, placement: "feed" };
    await expect(AGENT_TOOLS.get("publish_instagram")!.prepare!(post, { seatId: "none", admin })).rejects.toThrow("isn't connected");
    await saveInstagramConnection(SERVER, { ig_user_id: "1", username: "invented", access_token: "invented-key", token_expires_at: new Date(Date.now() + 9e8).toISOString() }, admin.id);
    expect(await run("publish_instagram", post)).toMatchObject({ posted: true, media_id: "media-1" });
    expect((await run("list_designs")).designs[0].on_instagram).toBe(true);
  });

  it("read_link_document reads Google links only", async () => {
    vi.stubGlobal("fetch", async () => new Response("The plan", { headers: { "content-type": "text/plain" } }));
    expect(await run("read_link_document", { url: "https://docs.google.com/document/d/abcdefghijklmnopqrstuvwxyz/edit" })).toMatchObject({ text: "The plan" });
    await expect(run("read_link_document", { url: "https://example.test/x" })).rejects.toThrow();
  });
});
