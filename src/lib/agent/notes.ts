/**
 * The tool results the loop writes for changes that never ran (client-safe,
 * so the chat can show them as "not run" rather than as failures).
 */
export const DECLINED = "Declined by the admin.";
export const REPLIED =
  "Not run: instead of confirming, the admin replied (next message). Take their reply into account and propose the change again if it still applies.";
export const HELD_BACK =
  "Not shown to the admin: another change in the same step was invalid. Fix that one, then propose all the changes again.";
export const MOVED_ON = "Not run: the conversation moved on before the admin decided.";

/**
 * Written by the chat for a change the admin confirmed whose answer never
 * came back: it may have run (not a "not run" note).
 */
export const ANSWER_LOST =
  "Unknown whether this ran: the admin confirmed it, but the server's answer was lost. Check whether it took effect (e.g. with get_event) before proposing it again.";

export const NOT_RUN_NOTES: readonly string[] = [DECLINED, REPLIED, HELD_BACK, MOVED_ON];
