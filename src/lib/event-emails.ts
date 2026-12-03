import "server-only";

/*
 * Event emails (transactional, via Resend): waitlist promotions, day-before
 * reminders and admin messages to an event's participants.
 *
 * FOUNDATION STUB — the real implementation lands with the event-emails work
 * package. Callers can already depend on these signatures.
 */

/**
 * Emails every member whose waitlist spot was confirmed (promoted_at set)
 * and who hasn't been told yet (promotion_notified_at null), then marks them
 * notified. Limit to one event with `eventId`, or sweep all upcoming events.
 * Returns how many members were notified. Never throws.
 */
export async function notifyPromotions(eventId?: string): Promise<number> {
  void eventId;
  return 0;
}
