import { describe, expect, it, vi } from "vitest";

import { composeMessage, parseMessage, safeFileName, type AgentAttachment } from "@/lib/agent/attachments";
import { ToolInputError } from "@/lib/agent/errors";
import {
  draftFromRow,
  draftOf,
  editedGallery,
  eventIssues,
  normalizeCategory,
  normalizeEventInput,
  normalizeTime,
  slugify,
  toImageKitPath,
  updateChangesOf,
  validDate,
} from "@/lib/agent/event-input";
import { eventDateLabel } from "@/lib/agent/event-preview";
import { agentInstructions } from "@/lib/agent/instructions";
import { cachedLoader, imageUrl, withImageParts } from "@/lib/agent/vision";
import { BODY_TEMPLATE } from "@/lib/event-template";

/**
 * The Agent's event input without a database: what models really send
 * (times as get_event returns them, full image URLs, category labels,
 * `changes` as a string…) becomes exactly what the admin form saves, and
 * anything the database would refuse is a readable error for the model.
 * Plus the chat's attachment list, the image parts and the instructions.
 */

const BASE = {
  title: "Sunday Long Run",
  slug: "sunday-long-run-20270110",
  excerpt: "Twenty easy kilometres along the Isar, then coffee.",
  cover: "/YRC/Events/IMG_1.jpg",
  event_date: "2027-01-10",
  location: "Tierpark",
  city: "Munich",
  category: "long-run",
};

const create = (extra: Record<string, unknown> = {}) => normalizeEventInput({ ...BASE, ...extra }, "create");
const fails = (fn: () => unknown, message: RegExp) => {
  expect(fn).toThrow(ToolInputError);
  expect(fn).toThrow(message);
};

describe("normalizeTime", () => {
  it.each([
    ["07:45", "07:45"],
    ["7:45", "07:45"],
    ["07:45:00", "07:45"],
    ["7.45", "07:45"],
    ["7h45", "07:45"],
    ["7:45 pm", "19:45"],
    ["12:00 am", "00:00"],
    ["12 pm", "12:00"],
    ["23:59", "23:59"],
  ])("%s → %s", (input, expected) => expect(normalizeTime(input)).toBe(expected));

  it.each(["24:00", "7", "13:00 pm", "07:60", "morning", ""])("refuses %j", (input) => expect(normalizeTime(input)).toBeNull());
});

describe("toImageKitPath", () => {
  const endpoint = "https://ik.imagekit.io/yrc";
  it.each([
    ["/YRC/Events/a.jpg", "/YRC/Events/a.jpg"],
    ["https://ik.imagekit.io/yrc/YRC/Events/a.jpg", "/YRC/Events/a.jpg"],
    ["https://ik.imagekit.io/yrc/YRC/Events/a.jpg?tr=w-400", "/YRC/Events/a.jpg"],
    ["https://ik.imagekit.io/other/YRC/a.jpg", "/YRC/a.jpg"],
    ["/YRC/Events/clip one.mov", "/YRC/Events/clip%20one.mov"],
  ])("%s → %s", (input, expected) => expect(toImageKitPath(input, endpoint)).toBe(expected));

  it.each(["https://example.com/a.jpg", "YRC/a.jpg", "//evil.example/a.jpg", "  "])("refuses %j", (input) =>
    expect(toImageKitPath(input, endpoint)).toBeNull(),
  );
});

describe("small normalizers", () => {
  it("maps category labels and spellings to the slugs", () => {
    expect(normalizeCategory("Long run")).toBe("long-run");
    expect(normalizeCategory("long_run")).toBe("long-run");
    expect(normalizeCategory("Trail run")).toBe("trail");
    expect(normalizeCategory("SOCIAL")).toBe("social");
    expect(normalizeCategory("yoga")).toBeNull();
  });

  it("slugifies free text", () => {
    expect(slugify("Sunday Long Run!")).toBe("sunday-long-run");
    expect(slugify("Lauf über die Straße")).toBe("lauf-uber-die-strasse");
    expect(slugify("--A  b--")).toBe("a-b");
  });

  it("accepts only real calendar dates", () => {
    expect(validDate("2027-02-28")).toBe(true);
    expect(validDate("2027-02-30")).toBe(false);
    expect(validDate("2027-2-3")).toBe(false);
  });

  it("labels dates and ranges", () => {
    expect(eventDateLabel("2027-01-09")).toBe("Sat 9 Jan 2027");
    expect(eventDateLabel("2027-01-09", "2027-01-10")).toBe("Sat 9 – Sun 10 Jan 2027");
    expect(eventDateLabel("2027-01-31", "2027-02-01")).toBe("Sun 31 Jan – Mon 1 Feb 2027");
    expect(eventDateLabel("2026-12-31", "2027-01-02")).toBe("Thu 31 Dec 2026 – Sat 2 Jan 2027");
    expect(eventDateLabel("nope")).toBe("nope");
  });
});

describe("normalizeEventInput (create)", () => {
  it("undoes HTML escaping some models add, so the sign-off quote still works", () => {
    const { fields } = create({ body: "## Meet &amp; move\n\n&gt; Coffee at &quot;Seeblick&quot;, it&#39;s on us.", title: "Run &amp; Coffee" });
    expect(fields.body).toBe('## Meet & move\n\n> Coffee at "Seeblick", it\'s on us.');
    expect(fields.title).toBe("Run & Coffee");
  });

  it("lists every missing required field at once", () => {
    fails(() => normalizeEventInput({ title: "x" }, "create"), /Missing required fields: slug, excerpt, cover, event_date, location, city, category/);
  });

  it("refuses unknown fields instead of silently ignoring them", () => {
    fails(() => create({ start: "08:00" }), /Unknown event field: start\. Valid fields:.*start_time/);
  });

  it("normalizes what models typically send", () => {
    const { fields } = create({
      category: "Long run",
      slug: "Sunday Long Run 20270110",
      cover: "https://ik.imagekit.io/yrc/YRC/Events/IMG_1.jpg?tr=w-800",
      start_time: "7:45:00",
      duration_minutes: "90",
      distance_km: "21,1",
      elevation_gain_m: 120.4,
      capacity: "25",
      recurrence: "none",
      end_date: "2027-01-10",
      event_date: "2027-01-10T00:00:00Z",
      meeting_point: "Tierpark\r\nMain gate ",
    });
    expect(fields).toMatchObject({
      category: "long-run",
      slug: "sunday-long-run-20270110",
      cover: "/YRC/Events/IMG_1.jpg",
      start_time: "07:45",
      duration_minutes: 90,
      distance_km: 21.1,
      elevation_gain_m: 120,
      capacity: 25,
      recurrence: null,
      event_date: "2027-01-10",
      end_date: null, // same day as the start: not a multi-day event
      meeting_point: "Tierpark\nMain gate",
    });
  });

  it.each([
    [{ start_time: "25:00" }, /start_time must be a time as HH:MM/],
    [{ duration_minutes: 2 }, /duration_minutes must be a whole number of minutes from 5 to 4320/],
    [{ duration_minutes: 90.5 }, /duration_minutes/],
    [{ distance_km: 0 }, /distance_km must be more than 0/],
    // Rounded to the column's 2 decimals before the check.
    [{ distance_km: 9999.999 }, /distance_km must be more than 0 and under 10000/],
    [{ distance_km: 0.004 }, /distance_km must be more than 0/],
    [{ elevation_gain_m: -5 }, /elevation_gain_m must be 0 or more/],
    [{ capacity: 0 }, /capacity must be a whole number from 1 to 10000/],
    [{ category: "yoga" }, /category must be one of: race, training/],
    [{ event_date: "2027-02-30" }, /event_date" must be a date as YYYY-MM-DD/],
    [{ event_date: "next Saturday" }, /event_date" must be a date/],
    [{ end_date: "2027-01-09" }, /end_date can't be before event_date/],
    [{ cover: "https://example.com/x.jpg" }, /"cover" must be an ImageKit image path/],
    [{ cover: "/YRC/Events/clip.mov" }, /"cover" must be a photo, not a video/],
    [{ slug: "sunday--run" }, /may only contain a-z, 0-9 and single dashes/],
    [{ slug: "läuft!" }, /e\.g\. "lauft"/],
    [{ registration_url: "yasrise.run/events/x" }, /full https:\/\/ link/],
    [{ registration_url: "https://yasrise.run/events/x" }, /only for an external sign-up page/],
    [{ registration_url: "ftp://example.com" }, /http\(s\) link/],
    [{ recurrence: "monthly" }, /recurrence must be "weekly" or null/],
    [{ title: "x".repeat(201) }, /"title" is 201 characters; keep it to 200/],
    [{ title: "   " }, /"title" can't be empty/],
    [{ title: 42 }, /"title" must be a string/],
    [{ what_to_bring: "x".repeat(501) }, /what_to_bring/],
    [{ route_gpx_path: "/tmp/x.gpx" }, /routes\/<id>\.gpx/],
    [{ route_gpx_path: "routes/00000000-0000-4000-8000-000000000001.gpx", remove_route: true }, /either route_gpx_path/],
    [{ gallery: "nope" }, /"gallery" must be an array/],
    [{ gallery: [{ src: "https://example.com/a.jpg" }] }, /gallery\[0\] needs "src"/],
    [{ gallery: [{ src: "/a.mp4", poster: "https://example.com/p.jpg" }] }, /gallery\[0\]\.poster/],
    [{ gallery: Array.from({ length: 41 }, (_, i) => `/a${i}.jpg`) }, /at most 40 items/],
    [{ add_to_gallery: [] }, /Unknown event field: add_to_gallery/],
  ])("refuses %j", (extra, message) => fails(() => create(extra), message));

  it("takes gallery items as paths or objects, with URLs, and infers types", () => {
    const { fields } = create({
      gallery: [
        "/YRC/Events/a.jpg",
        { src: "https://ik.imagekit.io/yrc/YRC/Events/b.MOV", poster: "/YRC/Events/b-poster.jpg", alt: "  Hill reps " },
        { src: "/YRC/Events/c.jpg", type: "image", extra: "dropped" },
      ],
    });
    expect(fields.gallery).toEqual([
      { src: "/YRC/Events/a.jpg", type: "image" },
      { src: "/YRC/Events/b.MOV", type: "video", poster: "/YRC/Events/b-poster.jpg", alt: "Hill reps" },
      { src: "/YRC/Events/c.jpg", type: "image" },
    ]);
    expect(create({ gallery: JSON.stringify(["/YRC/x.jpg"]) }).fields.gallery).toEqual([{ src: "/YRC/x.jpg", type: "image" }]);
    expect(create({ gallery: null }).fields.gallery).toEqual([]);
  });

  it("takes a chat GPX path or a removal", () => {
    expect(create({ route_gpx_path: "/routes/00000000-0000-4000-8000-000000000001.gpx" }).route).toEqual({
      path: "routes/00000000-0000-4000-8000-000000000001.gpx",
    });
    expect(create({ remove_route: true }).route).toEqual({ remove: true });
    expect(create({ route_gpx_path: "" }).route).toBeUndefined();
  });

  it("clears optional fields with null or an empty string", () => {
    const { fields } = create({ start_time: "", meeting_point: null, capacity: null, registration_url: "", overview: " " });
    expect(fields).toMatchObject({ start_time: null, meeting_point: null, capacity: null, registration_url: null, overview: null });
  });
});

describe("normalizeEventInput (update) and its helpers", () => {
  it("takes any subset, and refuses emptying a required field", () => {
    expect(normalizeEventInput({ start_time: "08:00" }, "update").fields).toEqual({ start_time: "08:00" });
    fails(() => normalizeEventInput({ cover: null }, "update"), /"cover" can't be empty/);
    fails(() => normalizeEventInput({ city: "" }, "update"), /"city" can't be empty/);
  });

  it("edits the gallery in place", () => {
    const input = normalizeEventInput(
      { add_to_gallery: [{ src: "/YRC/n.jpg" }], remove_from_gallery: ["/YRC/a.jpg", { src: "https://ik.imagekit.io/yrc/YRC/b.jpg" }] },
      "update",
    );
    expect(input.galleryAdd).toEqual([{ src: "/YRC/n.jpg", type: "image" }]);
    expect(input.galleryRemove).toEqual(["/YRC/a.jpg", "/YRC/b.jpg"]);
    fails(() => normalizeEventInput({ gallery: [], add_to_gallery: ["/YRC/n.jpg"] }, "update"), /either gallery/);
    fails(() => normalizeEventInput({ remove_from_gallery: 5 }, "update"), /must be a list of gallery src paths/);
  });

  it("editedGallery appends without duplicates, removes, and refuses unknown items", () => {
    const current = [
      { src: "/a.jpg", type: "image" as const },
      { src: "/b.jpg", type: "image" as const },
    ];
    expect(editedGallery(current, [{ src: "/b.jpg", type: "image" }, { src: "/c.jpg", type: "image" }], ["/a.jpg"])).toEqual([
      { src: "/b.jpg", type: "image" },
      { src: "/c.jpg", type: "image" },
    ]);
    fails(() => editedGallery(current, [], ["/zzz.jpg"]), /Not in the gallery: \/zzz\.jpg/);
    fails(() => editedGallery(current, Array.from({ length: 39 }, (_, i) => ({ src: `/n${i}.jpg`, type: "image" as const }))), /at most 40/);
  });

  it("updateChangesOf takes an object, a JSON string or top-level fields", () => {
    expect(updateChangesOf({ slug: "x", changes: { title: "A" } })).toEqual({ title: "A" });
    expect(updateChangesOf({ slug: "x", changes: '{"title":"A"}' })).toEqual({ title: "A" });
    expect(updateChangesOf({ slug: "x", title: "A", apply_to_following_weeks: false })).toEqual({ title: "A" });
    expect(updateChangesOf({ slug: "x", changes: {}, start_time: "08:00" })).toEqual({ start_time: "08:00" });
    fails(() => updateChangesOf({ slug: "x" }), /No changes given/);
    fails(() => updateChangesOf({ slug: "x", changes: "{oops" }), /"changes" must be an object/);
    fails(() => updateChangesOf({ slug: "x", changes: ["title"] }), /"changes" must be an object/);
  });

  it("draftFromRow reads a DB row like the form shows it", () => {
    const draft = draftFromRow({
      ...BASE,
      start_time: "07:45:00",
      distance_km: "21.10",
      capacity: 20,
      duration_minutes: null,
      gallery: [{ src: "/a.jpg" }],
      body: null,
      recurrence: "weekly",
    });
    expect(draft).toMatchObject({ start_time: "07:45", distance_km: 21.1, capacity: 20, duration_minutes: null, body: "", recurrence: "weekly" });
    expect(draft.gallery).toEqual([{ src: "/a.jpg", type: "image" }]);
  });
});

describe("eventIssues", () => {
  const today = "2026-12-19";
  const complete = draftOf({
    ...create().fields,
    start_time: "08:00",
    duration_minutes: 120,
    meeting_point: "Tierpark main gate",
    overview: "**21 km** on **Sunday**.",
    body: "### Sunday Long Run · Munich · 10 January 2027\n\nEasy.\n\n## Meet & move\n\n- **07:45** · **Meet:** hi.\n- **08:00** · **Go:** run.",
  });

  it("finds nothing on a complete event", () => {
    expect(eventIssues(complete, { today, isNew: true })).toEqual([]);
  });

  it("names what's missing", () => {
    const issues = eventIssues(draftOf(create().fields), { today });
    expect(issues).toEqual([
      expect.stringMatching(/^No start time/),
      "No meeting point.",
      "No duration.",
      expect.stringMatching(/^No overview/),
      'No "Explore the details" body.',
    ]);
  });

  it("catches template leftovers, a wrong body date and a start time missing from the timeline", () => {
    const issues = eventIssues({ ...complete, start_time: "08:30", body: BODY_TEMPLATE }, { today });
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/template placeholders \("City · 1 January 2027"/),
        "The body's first line says 2027-01-01, but the event date is 2027-01-10.",
        expect.stringMatching(/start time 08:30 isn't in the "Meet & move" timeline \(07:45, 08:00, 09:15\)/),
      ]),
    );
  });

  it("flags past dates (new events only), posterless videos, long copy and external sign-up", () => {
    const event = {
      ...complete,
      event_date: "2026-12-01",
      body: "",
      excerpt: "x".repeat(190),
      overview: "a\nb\nc\nd",
      gallery: [
        { src: "/a.mp4", type: "video" as const },
        { src: "/b.mp4", type: "video" as const },
        { src: "/c.mp4", type: "video" as const, poster: "/c.jpg" },
      ],
      registration_url: "https://race.example/entry",
      finish_point: " Tierpark main gate",
    };
    const issues = eventIssues(event, { today, isNew: true });
    expect(issues).toEqual(
      expect.arrayContaining([
        "The date (2026-12-01) is in the past.",
        "2 gallery videos have no poster image (the gallery card needs a still).",
        expect.stringMatching(/excerpt is long for a tagline \(190/),
        expect.stringMatching(/more than 3 lines/),
        "The extra sign-up button is labelled “Join with Strava”, but registration_url goes to race.example.",
        expect.stringMatching(/finish point is the meeting point/),
      ]),
    );
    expect(eventIssues(event, { today })).not.toContain("The date (2026-12-01) is in the past.");
    // A Strava club event link is what the button is for.
    const strava = eventIssues({ ...event, registration_url: "https://www.strava.com/clubs/1/group_events/2" }, { today });
    expect(strava.join(" ")).not.toMatch(/Join with Strava/);
  });

  it("weekly runs: a dated slug, and no date in the shared body", () => {
    const issues = eventIssues({ ...complete, recurrence: "weekly", slug: "sunday-long-run" }, { today });
    expect(issues).toEqual(
      expect.arrayContaining([
        "Weekly run: every week shares this body, so leave the date out of its first line.",
        "Weekly runs use slugs ending in the date (e.g. sunday-long-run-20270110).",
      ]),
    );
    expect(eventIssues({ ...complete, recurrence: "weekly", body: complete.body.replace(" · 10 January 2027", "") }, { today })).toEqual([]);
  });
});

describe("chat attachments", () => {
  const files: AgentAttachment[] = [
    { kind: "image", path: "/YRC/Events/IMG_1_abc.jpg", width: 4032, height: 3024 },
    { kind: "video", path: "/YRC/Events/clip_x.mp4", poster: "/YRC/Events/clip_x-poster.jpg", width: 1080, height: 1920 },
    { kind: "image", path: "/YRC/Events/square.png", width: 1000, height: 1000 },
    { kind: "image", path: "/YRC/Events/nosize.jpg" },
    { kind: "route", path: "routes/00000000-0000-4000-8000-000000000001.gpx", km: 14.2 },
  ];

  it("writes a readable list and reads it back", () => {
    const message = composeMessage("  Trail day on the 16th ", files);
    expect(message).toBe(`Trail day on the 16th

Attached files:
- image /YRC/Events/IMG_1_abc.jpg (4032×3024, landscape)
- video /YRC/Events/clip_x.mp4, poster /YRC/Events/clip_x-poster.jpg (1080×1920, portrait)
- image /YRC/Events/square.png (1000×1000, square)
- image /YRC/Events/nosize.jpg
- GPX route routes/00000000-0000-4000-8000-000000000001.gpx (14.2 km)`);
    expect(parseMessage(message)).toEqual({ text: "Trail day on the 16th", attachments: files });
    expect(parseMessage(composeMessage("", files.slice(0, 1)))).toEqual({ text: "", attachments: files.slice(0, 1) });
    expect(composeMessage("just text", [])).toBe("just text");
  });

  it("leaves a typed heading alone", () => {
    const typed = "My notes\nAttached files:\nthe flyer is on WhatsApp";
    expect(parseMessage(typed)).toEqual({ text: typed, attachments: [] });
    expect(parseMessage("Attached files: none")).toEqual({ text: "Attached files: none", attachments: [] });
  });

  it("makes file names safe for ImageKit and URLs", () => {
    expect(safeFileName("IMG 12 (1).HEIC")).toBe("IMG-12-1.HEIC");
    expect(safeFileName("Läufer Foto.jpg")).toBe("Laufer-Foto.jpg");
    expect(safeFileName("((()))")).toBe("file");
    expect(safeFileName("route.gpx")).toBe("route.gpx");
  });
});

describe("withImageParts", () => {
  const endpoint = "https://ik.imagekit.io/yrc/";
  const msg = (text: string) => ({ role: "user" as const, content: text });
  const bytes = new Uint8Array([1, 2, 3]);
  const transform = "?tr=w-1568,h-1568,c-at_max,f-jpg,q-80";

  it("adds each listed photo and video poster after a line naming it, fetched resized as JPEG", async () => {
    const content = composeMessage("flyer and photos", [
      { kind: "image", path: "/YRC/Events/flyer.HEIC" },
      { kind: "video", path: "/YRC/Events/c.mp4", poster: "/YRC/Events/c-poster.jpg" },
      { kind: "video", path: "/YRC/Events/d.mp4" },
      { kind: "route", path: "routes/00000000-0000-4000-8000-000000000001.gpx" },
    ]);
    const load = vi.fn(async () => bytes);
    const [out] = await withImageParts([msg(content)], { endpoint, load });
    expect(load.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      `https://ik.imagekit.io/yrc/YRC/Events/flyer.HEIC${transform}`,
      `https://ik.imagekit.io/yrc/YRC/Events/c-poster.jpg${transform}`,
    ]);
    expect(out).toEqual({
      role: "user",
      content: [
        { type: "text", text: content },
        { type: "text", text: "Image /YRC/Events/flyer.HEIC:" },
        { type: "file", mediaType: "image/jpeg", data: { type: "data", data: bytes } },
        { type: "text", text: "Poster of video /YRC/Events/c.mp4:" },
        { type: "file", mediaType: "image/jpeg", data: { type: "data", data: bytes } },
      ],
    });
  });

  it("leaves out a picture that can't be fetched, with a note, instead of failing", async () => {
    const content = composeMessage("", [
      { kind: "image", path: "/YRC/gone.jpg" },
      { kind: "image", path: "/YRC/ok.jpg" },
    ]);
    const load = async (url: string) => (url.includes("gone") ? null : bytes);
    const [out] = await withImageParts([msg(content)], { endpoint, load });
    const parts = (out.content as { type: string; text?: string }[]).slice(1);
    expect(parts.map((p) => p.type)).toEqual(["text", "text", "file"]);
    expect(parts[0].text).toBe("Image /YRC/gone.jpg: (could not be loaded, so you can't see it)");
  });

  it("sends only the newest pictures (and says how many it left out), leaves other messages and an unset endpoint alone", async () => {
    const photos = (n: number, prefix: string) =>
      composeMessage(prefix, Array.from({ length: n }, (_, i) => ({ kind: "image" as const, path: `/${prefix}${i}.jpg` })));
    const history = [msg(photos(3, "old")), { role: "assistant" as const, content: "ok" }, msg(photos(2, "new"))];
    const load = async () => bytes;
    const out = await withImageParts(history, { endpoint, max: 4, load });
    const files = (m: (typeof out)[number]) => (Array.isArray(m.content) ? m.content.filter((p) => p.type === "file").length : 0);
    expect(out.map(files)).toEqual([2, 0, 2]);
    expect(JSON.stringify(out[0])).toContain("1 more attached pictures are not shown to you");
    expect(out[1]).toBe(history[1]);
    expect(await withImageParts(history, { endpoint: "", load })).toEqual(history);
    expect(await withImageParts([msg("no files")], { endpoint, load })).toEqual([msg("no files")]);
  });

  it("escapes spaces, ? and # in a hand-typed path, keeps %20 as it is", () => {
    expect(imageUrl(endpoint, "/YRC/My Run/a?b#c.jpg")).toBe(`https://ik.imagekit.io/yrc/YRC/My%20Run/a%3Fb%23c.jpg${transform}`);
    expect(imageUrl(endpoint, "/YRC/My%20Run/a.jpg")).toBe(`https://ik.imagekit.io/yrc/YRC/My%20Run/a.jpg${transform}`);
  });

  it("cachedLoader fetches each URL once per turn", async () => {
    const load = vi.fn(async () => bytes);
    const cached = cachedLoader(load);
    await Promise.all([cached("a"), cached("a"), cached("b")]);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe("agentInstructions", () => {
  const now = new Date("2026-12-19T10:00:00Z"); // a Saturday

  it("gives today, a weekday calendar and the body template", () => {
    const text = agentInstructions({ now, vision: true });
    expect(text).toContain("Today is Saturday, 19 December 2026 (2026-12-19)");
    expect(text).toContain("- Mon 14 Dec = 2026-12-14 · Tue 15 Dec = 2026-12-15");
    expect(text).toContain("Sat 16 Jan = 2027-01-16");
    expect(text).toContain("## Pack your kit");
    expect(text).toContain("Attached files:");
    expect(text).toContain("You can see the attached photos");
    expect(text).toContain("race, training, social, camp, community-run, long-run, drills, swim, trail");
  });

  it("tells a model without vision to rely on the list", () => {
    expect(agentInstructions({ now, vision: false })).toContain("This model can't see images");
  });
});
