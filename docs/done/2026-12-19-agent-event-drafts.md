# Agent: event drafts from a dump, edits with before/after

- **What**: the admin Agent turns whatever an admin drops in (text, flyer, photos, videos, GPX, text files) into one `create_event` draft shown as the event page card; existing events get one `update_event` with a before/after card, plus a review of the page (`issues`). The admin confirms, cancels or replies to revise. How it works: [admin agent](../system/admin-agent.md).
- **Where**: `src/lib/agent/` (`event-input.ts` rules, `event-preview.ts` card data, `instructions.ts` prompt, `vision.ts` pictures, `attachments.ts`, `media-check.ts`, `notes.ts`), `tools.ts` (`prepare` per write tool), `loop.ts`, `src/components/admin-agent.tsx` + `admin-agent-preview.tsx`, `src/lib/event-route.ts` (GPX storage shared with the form), `src/lib/event-template.ts`.
- **Decisions**:
  - Validate at proposal time (`prepare`), not only on write: the admin only ever sees changes that can be saved.
  - Pictures stay out of the transcript (paths only) and are fetched server-side per turn as bytes, so every provider gets them and a missing one can't break the chat.
  - Weekly propagation copies only the changed columns from the Agent (the form still copies the whole week); past weeks keep their edits.
  - `registration_url` is the "Join with Strava" button, next to Register (never instead of it).
  - `recurrence` is a string enum (`weekly` / `none`): some providers refuse `null` in an enum.
  - A moved event keeps its length (end date shifts) and gets `is_past` from its new dates; deleting the newest week of a live weekly run is refused, since the lifecycle job would bring it back.
  - A confirmed change whose answer was lost is marked "May have run" (`ANSWER_LOST`), never "Not run".
- **Gotchas**:
  - Real-model behaviour was simulated (models playing the Agent on its real prompt and schemas); a live run through the AI Gateway still needs a key.
  - The event form's meeting/finish fields are textareas now (multi-line places), capped at 500 like the Agent.
  - `/admin/newsletter`'s table wrapper is `relative` so its sr-only header can't widen the page at 360 px.
