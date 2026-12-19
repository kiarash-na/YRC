# Mailboxes, Studio, journal admin, Agent intake and routing, Instagram groundwork

- **What**: kambiz@ and info@yasrise.run as Resend Inboxes with `/admin/mail` and new-mail reminders ([mail](../system/mail.md)); `/admin/brand`, `/admin/studio` (code templates → PNG → media library) and `/admin/journal` with drafts ([studio](../system/studio.md)); Instagram connect/publish groundwork ([instagram](../system/instagram.md)); the Agent reads PDF/Word/Google links, takes voice notes, files chat uploads into their folders, routes Auto between Haiku and Sonnet, and has mail, journal, design and Instagram tools ([admin agent](../system/admin-agent.md)). Migration 0020.
- **Decisions**:
  - Mail on the root domain (Resend receiving MX on `yasrise.run`); sending for newsletters stays on `mail.yasrise.run`. The reminder address lives in `mail_settings`, set through the DB, never in the repo.
  - Designs are specs drawn by `next/og`, not image templates: the Agent fills fields, the brand rules stay in code (`src/lib/brand.ts`), and one renderer serves the editor, the Agent's cards and saved PNGs. Canva's fonts and images stay out of the public repo; Mansalva stands in for the hand-marker face.
  - "One poster per event, the rest raw": `event-poster` is the only poster template; most posts are `photo-title` on a real photo.
  - Auto routing is a pure keyword/size rule (`routeModel`) so a confirm runs on the model that proposed it; revising a draft stays on Sonnet.
  - Chat uploads wait in `/YRC/Agent/Uploads` and move only when a change using them is confirmed, so abandoned drafts never litter event folders.
  - Instagram OAuth state is an HMAC (no cookie); the token renews from a daily cron once a week old.
- **Gotchas**:
  - Satori draws nothing for fully transparent text, has no `inset`, and lays out fragments in a row (see the studio page).
  - Transcription models need the gateway's `transcription()` API; `gpt-4o-mini-tts` isn't on the gateway (tests made audio with `gemini-3.8-flash-tts`).
  - `src/lib/imagekit.ts` pulls in the ImageKit React SDK, which Vitest can't resolve: server libs read `NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT` directly, and `loopToolOf` lives in `bind.ts` so fixtures don't load every tool.
  - A few test threads from the Resend setup and the launch checks sit in the mailboxes' Trash (Resend's API can't delete inbox threads for good yet).
- **Checked in production**: the Resend webhook for `https://yasrise.run/api/mail/webhook` is connected; a test from each mailbox to an outside address was delivered; mail sent to each mailbox triggered its reminder (a `mail_notifications` row each, the reminder delivered), with the reminder address pointed at a tester for the check and set back afterwards; a live Sonnet turn drafted a journal post and a photo-title post from a voice-note text and stopped at both approval cards.
