import { beforeAll, describe, expect, it } from "vitest";

import { member, SERVER, type Admin } from "@/db/access";
import * as content from "@/db/content";
import * as mail from "@/db/mail";
import * as studio from "@/db/studio";
import { isOn, setSwitch, SWITCHES, switchesOn } from "@/db/switches";

import { addEvent, addMember, query, withDatabase } from "../helpers/db";

// Ports supabase/tests/mailbox-studio.test.sql, and covers posts, texts, pictures and switches.
withDatabase();

let admin: Admin;
beforeAll(async () => {
  admin = { kind: "admin", id: await addMember("Admin") };
});

describe("journal", () => {
  it("shows visitors what is published, never a draft", async () => {
    const draft = await content.createPost(admin, { slug: "draft", title: "Draft", date: "2026-12-01", status: "draft", tags: ["a"], body: "x" });
    await content.createPost(admin, { slug: "live", title: "Live", date: "2026-12-02", highlights: ["/a.jpg"] });
    expect((await content.publishedPosts()).map((p) => p.slug)).toEqual(["live"]);
    expect((await content.publishedPosts())[0]).not.toHaveProperty("body");
    expect(await content.publishedPost("draft")).toBeNull();
    expect(await content.publishedPost("live")).toMatchObject({ highlights: ["/a.jpg"], tags: [] });
    expect((await content.allPosts(admin)).map((p) => p.slug)).toEqual(["live", "draft"]);
    expect(await content.updatePost(admin, draft.id, { status: "published" })).toMatchObject({ status: "published", tags: ["a"] });
    expect(await content.publishedPost("draft")).not.toBeNull();
    await expect(content.createPost(admin, { slug: "live", title: "x", date: "2026-12-02" })).rejects.toThrow(/UNIQUE/);
    await content.deletePost(admin, draft.id);
    expect(await content.getPost(admin, { slug: "draft" })).toBeNull();
    for (const who of [member(admin.id), null] as unknown as Admin[]) {
      for (const call of [() => content.allPosts(who), () => content.getPost(who, { slug: "live" }), () => content.createPost(who, {}),
        () => content.updatePost(who, "x", {}), () => content.deletePost(who, "x")]) await expect(call()).rejects.toThrow("Not allowed");
    }
  });
});

describe("texts and pictures", () => {
  it("are public, and pictures change only through an admin", async () => {
    await query(`INSERT INTO content_blocks (key, items) VALUES ('events.faqs', '[{"q":"Ü?"}]')`);
    expect(await content.contentBlock("events.faqs")).toEqual([{ q: "Ü?" }]);
    expect(await content.contentBlock("none")).toEqual([]);
    await query(`INSERT INTO content_blocks (key, items) VALUES ('no.list', '{"q":"Ü?"}')`);
    expect(await content.contentBlock("no.list")).toEqual([]);
    await content.saveSiteMedia(admin, "home.hero", [{ src: "/a.jpg" }]);
    await content.saveSiteMedia(admin, "home.hero", [{ src: "/b.jpg" }]);
    expect(await content.siteMedia()).toMatchObject([{ key: "home.hero", items: [{ src: "/b.jpg" }] }]);
    await expect(content.saveSiteMedia(admin, "Bad Key", [])).rejects.toThrow(/CHECK/);
    await content.resetSiteMedia(admin, "home.hero");
    expect(await content.siteMedia()).toEqual([]);
    await expect(content.saveSiteMedia(member("x") as never, "home.hero", [])).rejects.toThrow("Not allowed");
    await expect(content.resetSiteMedia(null as never, "home.hero")).rejects.toThrow("Not allowed");
  });
});

describe("mail", () => {
  it("the form never renames a known address, only fills an empty name", async () => {
    await mail.subscribe(SERVER, "Who@Example.test", "");
    await mail.subscribe(SERVER, "who@example.test", "First");
    await mail.subscribe(SERVER, "who@example.test", "Second");
    expect(await mail.subscribers(admin)).toMatchObject([{ email: "who@example.test", first_name: "First", source: "website" }]);
    expect(await mail.subscriberCount(admin)).toBe(1);
    expect(await mail.subscriberByEmail(SERVER, "WHO@example.test")).toMatchObject({ first_name: "First" });
    await mail.addSubscriber(admin, "Who@example.test", "Third");
    await mail.addSubscriber(admin, "hand@example.test", "Hand");
    expect((await mail.subscribers(admin)).map((row) => [row.first_name, row.source]).sort()).toEqual([["First", "website"], ["Hand", "admin"]]);
    await mail.removeSubscriber(admin, "hand@example.test");
    await mail.removeSubscriber(admin, "who@example.test");
    expect(await mail.subscriberCount(admin)).toBe(0);
  });

  it("one reminder per received mail, settings per mailbox", async () => {
    expect(await mail.claimNotification(SERVER, "e1", "info@yasrise.run")).toBe(true);
    expect(await mail.claimNotification(SERVER, "e1", "info@yasrise.run")).toBe(false);
    await mail.releaseNotification(SERVER, "e1");
    expect(await mail.claimNotification(SERVER, "e1", "info@yasrise.run")).toBe(true);
    await mail.saveMailSetting(admin, "info@yasrise.run", "notify_email", "someone@example.test", admin.id);
    await mail.saveMailSetting(admin, "info@yasrise.run", "signature", "Bye", "gone");
    expect(await mail.mailSettings(admin)).toEqual([{ inbox: "info@yasrise.run", notify_email: "someone@example.test", signature: "Bye" }]);
    expect(await query(`SELECT updated_by FROM mail_settings`)).toEqual([{ updated_by: admin.id }]);
    await expect(mail.saveMailSetting(admin, "info@yasrise.run", "notify_email", "not an email", admin.id)).rejects.toThrow(/CHECK/);
  });

  it("keeps unsent mails, and shows nothing of it to members or admins", async () => {
    await mail.keepMails(SERVER, []);
    await mail.keepMails(SERVER, [{ kind: "login", recipients: ["a@example.test"], subject: "Hi", message: { html: "<p>" } }]);
    expect(await mail.outbox(SERVER)).toMatchObject([{ kind: "login", recipients: ["a@example.test"], message: { html: "<p>" } }]);
    await expect(mail.outbox(admin as never)).rejects.toThrow("Not allowed");
    for (const who of [member(admin.id), null] as unknown as Admin[]) {
      for (const call of [() => mail.subscribers(who), () => mail.mailSettings(who), () => mail.subscriberCount(who), () => mail.removeSubscriber(who, "x"),
        () => mail.addSubscriber(who, "x@y", ""), () => mail.saveMailSetting(who, "a@b", "signature", null, "x"),
        () => mail.subscribe(who as never, "x@y", ""), () => mail.subscriberByEmail(who as never, "x"), () => mail.keepMails(who as never, []),
        () => mail.dropOldMails(who as never), () => mail.claimNotification(who as never, "x", "y"), () => mail.releaseNotification(who as never, "x")]) await expect(call()).rejects.toThrow("Not allowed");
    }
  });
});

describe("Studio and Instagram", () => {
  it("keeps designs and one connection, whose key only the site itself reads", async () => {
    const event = await addEvent(3, { slug: "with-design" });
    const row = { template: "photo-title", format: "post", title: "T", spec: { a: 1 }, image_path: "/YRC/x.png", caption: "", event_id: event };
    const made = await studio.createDesign(admin, row, "gone");
    expect(await query(`SELECT created_by FROM studio_designs`)).toEqual([{ created_by: admin.id }]);
    expect(made).toMatchObject({ spec: { a: 1 }, event_slug: "with-design", posted_at: null });
    await studio.setDesignCaption(admin, made.id, "Hello");
    await studio.markDesignPosted(admin, made.id, "ig-1");
    expect(await studio.designs(admin)).toMatchObject([{ caption: "Hello", instagram_media_id: "ig-1", posted_at: expect.any(String) }]);
    await studio.deleteDesign(admin, made.id);
    expect(await studio.getDesign(admin, made.id)).toBeNull();

    const account = { ig_user_id: "1", username: "u", access_token: "k", token_expires_at: "2027-01-01T00:00:00Z" };
    await studio.saveInstagramConnection(SERVER, account, admin.id);
    await studio.saveInstagramConnection(SERVER, { ...account, username: "v" }, admin.id);
    await studio.renewInstagramKey(SERVER, "k2", "2027-02-01T00:00:00Z");
    expect(await studio.instagramConnection(SERVER)).toMatchObject({ username: "v", access_token: "k2", refreshed_at: expect.any(String) });
    await expect(studio.instagramConnection(admin as never)).rejects.toThrow("Not allowed");
    await studio.dropInstagramConnection(SERVER);
    expect(await studio.instagramConnection(SERVER)).toBeNull();
    for (const who of [member(admin.id), null] as unknown as Admin[]) {
      for (const call of [() => studio.designs(who), () => studio.getDesign(who, "x"), () => studio.createDesign(who, row, "x"), () => studio.setDesignCaption(who, "x", ""),
        () => studio.markDesignPosted(who, "x", "y"), () => studio.deleteDesign(who, "x"), () => studio.saveInstagramConnection(who as never, account, "x"),
        () => studio.renewInstagramKey(who as never, "x", "y"), () => studio.dropInstagramConnection(who as never)]) await expect(call()).rejects.toThrow("Not allowed");
    }
  });
});

describe("switches", () => {
  it("are off without a row", async () => {
    for (const key of SWITCHES) expect(await isOn(key)).toBe(false);
    await setSwitch(SERVER, "mail", true);
    await setSwitch(SERVER, "strava", true);
    await setSwitch(SERVER, "strava", false);
    expect(await switchesOn(SERVER)).toEqual(["mail"]);
    expect(await isOn("strava")).toBe(false);
    await expect(setSwitch(admin as never, "mail", false)).rejects.toThrow("Not allowed");
  });
});
