import { describe, expect, it } from "vitest";

import {
  audienceCounts,
  berlinTomorrow,
  buildMessageEmail,
  buildPromotionEmail,
  buildReminderEmail,
  chunk,
  formatEventWhen,
  greetingName,
  placeLinks,
  renderEventEmailHtml,
  selectAudience,
  splitByEmail,
  validateEventMessage,
  type EmailEvent,
} from "@/lib/event-email-content";
import { addDays, berlinToday, isEventOver } from "@/lib/participants";

const event = (overrides: Partial<EmailEvent> = {}): EmailEvent => ({
  id: "11111111-1111-4111-8111-111111111111",
  slug: "trail-run-20261205",
  title: "Trails. Skills. Coffee.",
  event_date: "2026-12-05",
  end_date: null,
  start_time: "08:00:00",
  duration_minutes: 150,
  meeting_point: "Pasing station, Munich\nBahnhofstraße, 82490 Farchant",
  location: "Farchant station",
  city: "Farchant",
  what_to_bring: null,
  route_gpx_path: null,
  is_past: false,
  ...overrides,
});

describe("Berlin dates", () => {
  it("uses the Berlin calendar day, not UTC", () => {
    // 23:30 UTC on 3 Dec is already 4 Dec in Berlin (CET, +1).
    expect(berlinToday(new Date("2026-12-03T23:30:00Z"))).toBe("2026-12-04");
    expect(berlinToday(new Date("2026-12-03T22:59:59Z"))).toBe("2026-12-03");
    // Summer (CEST, +2): 22:30 UTC is already the next day.
    expect(berlinToday(new Date("2026-07-14T22:30:00Z"))).toBe("2026-07-15");
    expect(berlinToday(new Date("2026-07-14T21:59:00Z"))).toBe("2026-07-14");
  });

  it("gets tomorrow right around the spring-forward switch (29 Mar 2026)", () => {
    // Cron time (16:00 UTC) the day before the switch: 17:00 CET.
    expect(berlinTomorrow(new Date("2026-03-28T16:00:00Z"))).toBe("2026-03-29");
    // On the switch day itself (17:00 UTC = 19:00 CEST).
    expect(berlinTomorrow(new Date("2026-03-29T16:00:00Z"))).toBe("2026-03-30");
    // Just after Berlin midnight on the switch day (still CET: +1).
    expect(berlinToday(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-29");
    // The evening of the switch day: 21:30 UTC = 23:30 CEST, 22:30 UTC = 00:30 next day.
    expect(berlinToday(new Date("2026-03-29T21:30:00Z"))).toBe("2026-03-29");
    expect(berlinToday(new Date("2026-03-29T22:30:00Z"))).toBe("2026-03-30");
  });

  it("gets tomorrow right around the fall-back switch (25 Oct 2026)", () => {
    expect(berlinTomorrow(new Date("2026-10-24T16:00:00Z"))).toBe("2026-10-25");
    expect(berlinTomorrow(new Date("2026-10-25T16:00:00Z"))).toBe("2026-10-26");
    // Before the switch Berlin is +2: 22:30 UTC on the 24th = 00:30 on the 25th.
    expect(berlinToday(new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-25");
    // After it +1: 22:30 UTC on the 25th = 23:30 the same day.
    expect(berlinToday(new Date("2026-10-25T22:30:00Z"))).toBe("2026-10-25");
    expect(berlinToday(new Date("2026-10-25T23:00:00Z"))).toBe("2026-10-26");
  });

  it("rolls over months, years and leap days", () => {
    expect(berlinTomorrow(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01-01");
    expect(berlinToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("knows when an event is over (Berlin day, last day included)", () => {
    const over = (e: EmailEvent, now: string) => isEventOver(e, berlinToday(new Date(now)));
    expect(over(event(), "2026-12-05T22:30:00Z")).toBe(false); // 23:30 in Berlin on the 5th
    expect(over(event(), "2026-12-05T23:30:00Z")).toBe(true);
    expect(over(event({ end_date: "2026-12-06" }), "2026-12-05T23:30:00Z")).toBe(false);
    expect(over(event({ is_past: true }), "2026-01-01T00:00:00Z")).toBe(true);
  });
});

describe("audiences", () => {
  const regs = [
    { profile_id: "a", status: "confirmed" as const },
    { profile_id: "b", status: "waitlisted" as const },
    { profile_id: "c", status: null }, // pre-0014 row: confirmed
    { profile_id: "a", status: "confirmed" as const }, // duplicate
  ];

  it("selects each group once", () => {
    expect(selectAudience("confirmed", regs, [])).toEqual(["a", "c"]);
    expect(selectAudience("waitlisted", regs, [])).toEqual(["b"]);
    expect(selectAudience("all", regs, [])).toEqual(["a", "b", "c"]);
    expect(selectAudience("checked_in", regs, ["c", "x", "c"])).toEqual(["c", "x"]);
  });

  it("counts members and the ones with a real email per group", () => {
    const counts = audienceCounts([
      { registrationStatus: "confirmed", checkedInAt: "2026-12-05T08:00:00Z", email: "a@example.com" },
      { registrationStatus: "confirmed", checkedInAt: null, email: null },
      { registrationStatus: "waitlisted", checkedInAt: null, email: "b@example.com" },
      { registrationStatus: null, checkedInAt: "2026-12-05T08:05:00Z", email: "strava-1@strava.yasrise.run" },
    ]);
    expect(counts).toEqual({
      confirmed: { total: 2, reachable: 1 },
      waitlisted: { total: 1, reachable: 1 },
      all: { total: 3, reachable: 2 },
      checked_in: { total: 2, reachable: 1 },
    });
  });

  it("never emails Strava placeholders or members without an email", () => {
    const emails = new Map<string, string | null>([
      ["a", "runner@example.com"],
      ["b", "strava-42@strava.yasrise.run"],
      ["c", null],
    ]);
    const { reachable, unreachable, unknown } = splitByEmail(
      [{ profile_id: "a" }, { profile_id: "b" }, { profile_id: "c" }, { profile_id: "d" }, { profile_id: "a" }],
      emails,
    );
    expect(reachable).toEqual([{ profile_id: "a", email: "runner@example.com" }]);
    expect(unreachable.map((r) => r.profile_id)).toEqual(["b", "c"]);
    // Missing from the lookup (it failed): neither emailed nor marked, retried next run.
    expect(unknown.map((r) => r.profile_id)).toEqual(["d"]);
  });

  it("puts everyone in unknown when the Auth lookup returned nothing", () => {
    const { reachable, unreachable, unknown } = splitByEmail([{ profile_id: "a" }, { profile_id: "b" }], new Map());
    expect(reachable).toEqual([]);
    expect(unreachable).toEqual([]);
    expect(unknown.map((r) => r.profile_id)).toEqual(["a", "b"]);
  });

  it("chunks into batches of at most 100", () => {
    const items = Array.from({ length: 230 }, (_, i) => i);
    expect(chunk(items).map((c) => c.length)).toEqual([100, 100, 30]);
    expect(chunk([])).toEqual([]);
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });
});

describe("validateEventMessage", () => {
  it("accepts a clean message", () => {
    expect(validateEventMessage({ subject: "  Bus  at 7 ", body: "Hi\r\nall ", audience: "all" })).toEqual({
      ok: true,
      value: { subject: "Bus at 7", body: "Hi\nall", audience: "all" },
    });
  });

  it("refuses bad input with a human message", () => {
    expect(validateEventMessage({ subject: "x", body: "y", audience: "everyone" })).toEqual({
      ok: false,
      error: "Choose who gets the email.",
    });
    expect(validateEventMessage({ subject: " ", body: "y", audience: "confirmed" }).ok).toBe(false);
    expect(validateEventMessage({ subject: "x".repeat(151), body: "y", audience: "confirmed" }).ok).toBe(false);
    expect(validateEventMessage({ subject: "x".repeat(150), body: "y", audience: "confirmed" }).ok).toBe(true);
    expect(validateEventMessage({ subject: "x", body: "", audience: "confirmed" }).ok).toBe(false);
    expect(validateEventMessage({ subject: "x", body: "y".repeat(5001), audience: "confirmed" }).ok).toBe(false);
    expect(validateEventMessage({ subject: null, body: 5, audience: "checked_in" }).ok).toBe(false);
  });
});

describe("email content", () => {
  const links = { siteUrl: "https://yasrise.run" };

  it("writes the date and Berlin start time", () => {
    expect(formatEventWhen(event())).toBe("Saturday, 5 December 2026 · 08:00 (Berlin time)");
    expect(formatEventWhen(event({ start_time: null, end_date: "2026-12-06" }))).toBe(
      "Saturday, 5 December 2026 – Sunday, 6 December 2026",
    );
  });

  it("links every meeting point to a map", () => {
    expect(placeLinks("Marienplatz\nhttps://maps.app.goo.gl/abc", "Munich")).toEqual([
      "[Marienplatz · Munich](https://www.google.com/maps/search/?api=1&query=Marienplatz%2C%20Munich)",
      "[Open map · Munich](https://maps.app.goo.gl/abc)",
    ]);
    expect(placeLinks("Café (back door), Munich", "Munich")[0]).toBe(
      "[Café (back door), Munich](https://www.google.com/maps/search/?api=1&query=Caf%C3%A9%20%28back%20door%29%2C%20Munich)",
    );
  });

  it("strips formatting from names", () => {
    expect(greetingName("Ana")).toBe("Ana");
    expect(greetingName("[x](https://evil)")).toBe("xhttps://evil");
    expect(greetingName("  ")).toBe("there");
    expect(greetingName(null)).toBe("there");
  });

  it("builds the waitlist email", () => {
    const email = buildPromotionEmail(event(), "Ana", links);
    expect(email.subject).toBe("You're in: Trails. Skills. Coffee.");
    expect(email.text).toContain("Hi Ana,");
    expect(email.text).toContain("**When:** Saturday, 5 December 2026 · 08:00 (Berlin time)");
    expect(email.text).toContain("**Meeting points:**");
    expect(email.text).toContain("(https://yasrise.run/events/trail-run-20261205)");
    expect(email.text).toContain("(https://yasrise.run/events/trail-run-20261205/calendar.ics)");
    expect(email.text).toContain("unregister on the event page");
  });

  it("builds the reminder with kit list and route", () => {
    const email = buildReminderEmail(
      event({ what_to_bring: "- Trail shoes\n- Water", meeting_point: "Marienplatz" }),
      "Ana",
      { ...links, routeUrl: "https://x.supabase.co/storage/v1/object/public/event-routes/r.gpx" },
      "2026-12-04",
    );
    expect(email.subject).toBe("Tomorrow: Trails. Skills. Coffee. at 08:00");
    expect(email.text).toContain("**Trails. Skills. Coffee.** is tomorrow and your spot is confirmed.");
    expect(email.text).toContain("# What to bring\n\n- Trail shoes\n- Water");
    expect(email.text).toContain("**Meeting point:** [Marienplatz · Farchant]");
    expect(email.text).toContain("[Download the GPX file](https://x.supabase.co/storage/v1/object/public/event-routes/r.gpx)");
    expect(email.text).toContain("**Duration:** about 2 h 30 min");
    expect(email.text).toContain("calendar.ics");
    expect(email.text).toContain("unregister");
    expect(email.text).toContain("See you tomorrow,");

    const bare = buildReminderEmail(event({ start_time: null }), null, links, "2026-12-04");
    expect(bare.subject).toBe("Tomorrow: Trails. Skills. Coffee.");
    expect(bare.text).not.toContain("What to bring");
    expect(bare.text).not.toContain("GPX");
  });

  it("words an early or same-day reminder for the day it goes out", () => {
    const early = buildReminderEmail(event(), "Ana", links, "2026-12-01");
    // ICU versions differ on the comma after the weekday.
    expect(early.subject).toMatch(/^Reminder: Trails\. Skills\. Coffee\. on Sat,? 5 Dec at 08:00$/);
    expect(early.text).toContain("is coming up on Saturday, 5 December 2026 and your spot is confirmed");
    expect(early.text).toContain("See you there,");

    const sameDay = buildReminderEmail(event(), "Ana", links, "2026-12-05");
    expect(sameDay.subject).toBe("Today: Trails. Skills. Coffee. at 08:00");
    expect(sameDay.text).toContain("is today and your spot is confirmed");
    // A multi-day event that's already under way still reads "today".
    expect(buildReminderEmail(event({ end_date: "2026-12-07" }), null, links, "2026-12-06").subject).toMatch(/^Today: /);
  });

  it("signs an admin message off with the event", () => {
    const email = buildMessageEmail(event(), { subject: "Bus at 7", body: "Hi all,\n\n**Bring** a headlamp." }, links);
    expect(email.subject).toBe("Bus at 7");
    expect(email.text.startsWith("Hi all,\n\n**Bring** a headlamp.")).toBe(true);
    expect(email.text).toContain("[View the event](https://yasrise.run/events/trail-run-20261205)");
    expect(email.previewText).toBe("Hi all, Bring a headlamp.");
  });

  it("renders branded HTML without an unsubscribe link and escapes data", () => {
    const html = renderEventEmailHtml(
      { subject: "s", text: "<b>not html</b>\n\n**bold**", previewText: "p" },
      { title: "Run & <Coffee>" },
      { replyable: true },
    );
    expect(html).toContain("&lt;b&gt;not html&lt;/b&gt;");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("Run &amp; &lt;Coffee&gt;");
    expect(html).toContain("Just reply to this email.");
    expect(html).not.toContain("RESEND_UNSUBSCRIBE_URL");
    expect(html).not.toContain("yrc-source");
  });
});
