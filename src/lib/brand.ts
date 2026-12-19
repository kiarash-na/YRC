/**
 * The YRC brand in one place: colours, type, layout, voice and the pieces
 * designs are made of. /admin/brand shows it as the guideline, the Studio
 * templates (src/lib/studio/) draw with it, and the Agent reads its rules
 * (brandBrief) before it writes or designs anything. Client-safe.
 *
 * Where it comes from: the Canva running-club template the look started
 * from (dark grain, motion-blur photos, hand-marker titles, often hollow,
 * Poppins info in caps, stamps and stickers) mixed with the website's own
 * identity: monochrome with ONE accent, YRC yellow #ffcc04, and the
 * chevron. The template's own fonts and pictures are Canva's; the designs
 * here use free fonts and pieces redrawn in code.
 */

export const BRAND_COLORS = [
  { name: "Ink", value: "#181818", use: "Dark backgrounds (with grain). The base of most designs." },
  { name: "Ink 2", value: "#272727", use: "Cards, stamps and second surfaces on dark." },
  { name: "White", value: "#ffffff", use: "All text and line work on photos and dark." },
  { name: "Paper", value: "#f6f4f1", use: "Paper strips, light posters, tape labels." },
  { name: "YRC Yellow", value: "#ffcc04", use: "The one accent: one word, a bar, a badge, the chevron. Never a background for a whole design." },
  { name: "Grey", value: "#d9d9d9", use: "Thin rules and quiet labels." },
] as const;

export const BRAND = {
  ink: "#181818",
  ink2: "#272727",
  white: "#ffffff",
  paper: "#f6f4f1",
  accent: "#ffcc04",
  grey: "#d9d9d9",
} as const;

export const BRAND_FONTS = [
  {
    name: "Mansalva",
    role: "Display: titles, numbers, one-word shouts",
    rules:
      "Hand-marker titles, big (110–350 px on a 1080 px post). White, solid or hollow (outline only). Mix them: a solid word over a hollow one. Words may tilt a few degrees. Never for running text.",
    note: "Free stand-in for the template's hand-marker face.",
  },
  {
    name: "Poppins",
    role: "Information: dates, places, labels, captions on the image",
    rules:
      "UPPERCASE for labels and meta rows (Bold labels, Regular values, 24–44 px). Sentence case for longer lines. Light for quiet extras. The website uses Poppins too.",
    note: "Loaded on the site through next/font.",
  },
] as const;

/** Instagram sizes the Studio renders. */
export const BRAND_FORMATS = {
  post: { width: 1080, height: 1350, label: "Post 4:5" },
  story: { width: 1080, height: 1920, label: "Story 9:16" },
  square: { width: 1080, height: 1080, label: "Square 1:1" },
} as const;

export type BrandFormat = keyof typeof BRAND_FORMATS;

export const BRAND_LAYOUT = [
  "Margins 90 px left and right on a 1080 px canvas: content runs from x 90 to 990.",
  "Meta row at the top (y ≈ 70): up to three items in Poppins caps, e.g. COMMUNITY RUN · FREE · @YRC_MUNICH, or the date and time.",
  "Footer at the bottom (≈ 100 px from the edge): the YRC chevron + \"YRC Munich\", or the partner lock-up \"YRC Munich × Partner\".",
  "The title owns the middle. Split it over lines; tilt single words by −8° to +12°; mix solid and hollow.",
  "Photo designs: the full-bleed photo, a 20 % black veil, and a dark gradient behind the footer so the text always reads.",
  "Dark designs: Ink with film grain and one or two soft glows bleeding off a corner.",
  "Leave air. One idea per design; at most one yellow thing.",
] as const;

export const BRAND_ELEMENTS = [
  { name: "Chevron", how: "The YRC mark. White on photos and dark, yellow as the one accent, black on Paper." },
  { name: "Hollow title", how: "Mansalva with a white outline and no fill. The signature look of the Instagram posts (\"YRC Munich #12\")." },
  { name: "Episode number", how: "#12-style numbers in Mansalva for the weekly run series, under the title." },
  { name: "Meta row", how: "Three short caps items across the top in Poppins." },
  { name: "Outline pill", how: "A rounded white outline with one caps word inside: FREE ENTRY, ALL PACES, SOLD OUT." },
  { name: "Sun badge", how: "A small round sun / starburst, white or yellow, used as a bullet or a row of three." },
  { name: "Highlight bar", how: "A slightly tilted black or yellow bar with Poppins caps on it, for one line that must be seen." },
  { name: "Paper strip", how: "Off-white strips with dark Poppins text, stacked for date, time and place." },
  { name: "Tape label", how: "A short paper label, tilted, for a time or a tag." },
  { name: "Partner lock-up", how: "\"YRC Munich × Partner\" in the footer when a partner (a café, a brand) hosts with us." },
  { name: "Grain", how: "Fine film grain over dark backgrounds, so they never look flat." },
] as const;

export const BRAND_VOICE = {
  summary:
    "Warm, plain and upbeat. Short sentences. \"We\" and \"you\". A running crew talking to friends, not a brand talking to customers. Munich, road and trail, all paces welcome.",
  do: [
    "Lead with the run: what, when, where, how far.",
    "Name the people and the places (the café, the trail, the bridge).",
    "Write numbers as numbers: 18 km, 06:45, #12.",
    "Keep one clear ask: register on yasrise.run, tag a friend, see you Tuesday.",
    "English by default; German when the admin asks or the post is for a German partner.",
  ],
  dont: [
    "No hype words (epic, insane, crush it), no walls of emoji, no hashtag piles (3–6 tags at most).",
    "No made-up facts: dates, distances, prices and names only from the event or the admin.",
    "Don't promise what the event page doesn't say (prizes, medals, times).",
  ],
} as const;

export const BRAND_DOS = [
  "Use real photos from the runs: raw, moving, a bit grainy. They are the content.",
  "Make one poster per event; let the rest of the posts be the photos themselves with a light title.",
  "Keep text inside the 90 px margins and clear of the story's top and bottom 250 px (Instagram covers them).",
  "Yellow once per design, at most.",
] as const;

export const BRAND_DONTS = [
  "No other colours: no gradients of colour, no blue or red accents.",
  "No stock photos, no clip-art runners, no Canva template pictures.",
  "No more than two fonts, never the hand-marker face for running text.",
  "Don't cover faces with text; don't stretch or recolour photos.",
] as const;

/** Hashtags the posts use (a few per post, never all). */
export const BRAND_HASHTAGS = ["#yasrise", "#yrcmunich", "#munichrunners", "#runmunich", "#laufenmünchen", "#trailrunning", "#runclub"] as const;

export const BRAND_HANDLE = "@yrc_munich";
export const BRAND_SITE = "yasrise.run";

/** The guideline as a short brief for the Agent's prompt. */
export function brandBrief(): string {
  return [
    `Colours: ${BRAND_COLORS.map((c) => `${c.name} ${c.value}`).join(", ")}. Yellow is the only accent, at most once per design.`,
    `Type: ${BRAND_FONTS.map((f) => `${f.name} (${f.role})`).join("; ")}.`,
    `Layout: ${BRAND_LAYOUT.join(" ")}`,
    `Voice: ${BRAND_VOICE.summary} Do: ${BRAND_VOICE.do.join(" ")} Don't: ${BRAND_VOICE.dont.join(" ")}`,
    `Always: ${BRAND_DOS.join(" ")} Never: ${BRAND_DONTS.join(" ")}`,
    `Instagram: ${BRAND_HANDLE}; hashtags from ${BRAND_HASHTAGS.join(" ")}.`,
  ].join("\n");
}
