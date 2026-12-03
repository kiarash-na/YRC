# Newsletter (`/admin/newsletter`): Resend-backed subscribers and broadcasts

- **Subscribers**: the `newsletter_subscribers` table plus a Resend segment. Sign-up is single opt-in today ([legal placeholders](../backlog/07-legal-placeholders.md)).
- **What the page offers**:
  - broadcast drafts, scheduling and sending, with stats;
  - one-off/test emails;
  - recent emails;
  - suppressions;
  - domain status.
- **Code**:
  - operations in `src/lib/newsletter.ts`;
  - actions in `src/lib/actions/newsletter-admin.ts`;
  - the shared plain-text → branded HTML renderer in `src/lib/newsletter-template.ts`.
- Needs `RESEND_API_KEY`.
- Event emails are separate: [event emails](event-emails.md).
