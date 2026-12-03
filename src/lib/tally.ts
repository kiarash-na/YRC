/**
 * Join YRC signup lives in Tally — https://tally.so/r/44Zrzb
 * The form is the source of truth; never recreate it as a custom form.
 * The popup is driven by Tally's embed script (https://tally.so/widgets/embed.js),
 * which TallyOnDemand (src/components/tally-on-demand.tsx) loads on the
 * first click on a Join trigger — not on page load, so visitors don't
 * contact Tally until they open the form (/terms#cookies). Once loaded, the
 * script picks up the data-tally-* attributes or intercepts links using the
 * tally-open URL hash.
 *
 * No wave emoji shows in the popup: embed.js only shows one when both
 * emoji-text and emoji-animation are set, and only the animation is (kept
 * as it was).
 */

export const TALLY_FORM_ID = "44Zrzb";

export const TALLY_FORM_URL = `https://tally.so/r/${TALLY_FORM_ID}`;

/** Link-hash variant of the popup trigger, for plain <a href> CTAs. */
export const TALLY_POPUP_HASH = `#tally-open=${TALLY_FORM_ID}&tally-layout=modal&tally-width=500&tally-overlay=1&tally-emoji-animation=wave`;

/** data-tally-* attributes for buttons/clickable elements. */
export const tallyPopupAttributes = {
  "data-tally-open": TALLY_FORM_ID,
  "data-tally-layout": "modal",
  "data-tally-width": "500",
  "data-tally-overlay": "1",
  "data-tally-emoji-animation": "wave",
} as const;
