# Newsletter (`/admin/newsletter`): Resend-backed subscribers and broadcasts

- **Subscribers**: the `newsletter_subscribers` table plus a Resend segment. `source` says where a row came from (`admin`: added by hand, only for people who agreed). The website's form is guarded by Turnstile. Sign-up is single opt-in today ([legal placeholders](../backlog/07-legal-placeholders.md)).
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
- Needs `RESEND_API_KEY`. Changes need the switch `resend_writes`, sending needs `mail`, a broadcast both ([database](database.md)).
- Event emails are separate: [event emails](event-emails.md).
