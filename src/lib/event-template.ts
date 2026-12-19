/**
 * Starting point for a new event's "Explore the details" body: the agreed
 * event-page structure (see the trail and technique sessions). Lists whose
 * items start with a **HH:MM** time render as a timeline; the list under a
 * "Pack your kit" / "Bring along" heading renders as a checklist; a closing
 * "> …" line is the sign-off (src/lib/mdx-event.ts). Used by the admin event
 * form and the Agent's instructions.
 */
export const BODY_TEMPLATE = `### YRC Community Session · City · 1 January 2027

Join us for **X km** of … Expect … followed by coffee and an easy catch-up.

## The session

We kick off with a proper warm-up, then …

## Meet & move

- **07:45** · **Meeting point:** meet the crew.
- **08:00** · **Let's move:** start the session.
- **09:15** · **Coffee time:** grab a cup and settle in together.

## Is this your kind of morning?

You …

## Pack your kit

- Running shoes and weather-appropriate layers
- Water

## The finish line? Coffee.

After the session, we'll settle in for coffee at …

> Come for the run. Stay for the coffee.
`;

/** Phrases of BODY_TEMPLATE that mean a body was never filled in. */
export const BODY_TEMPLATE_PLACEHOLDERS = [
  "City · 1 January 2027",
  "**X km** of …",
  "Expect … followed",
  "warm-up, then …",
  "\nYou …",
  "coffee at …",
] as const;
