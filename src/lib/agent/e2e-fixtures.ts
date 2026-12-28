import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4Content } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";

import { parseMessage } from "@/lib/agent/attachments";
import { draftFromRow, draftOf, eventIssues, normalizeEventInput, updateChangesOf } from "@/lib/agent/event-input";
import { eventDateLabel, type FieldChange } from "@/lib/agent/event-preview";
import type { LoopTool } from "@/lib/agent/loop";
import { DECLINED, REPLIED } from "@/lib/agent/notes";
import { contentTools } from "@/lib/agent/tools-content";
import { mailTools } from "@/lib/agent/tools-mail";
import { loopToolOf } from "@/lib/agent/bind";

/**
 * Deterministic stand-ins for the Agent in token-free tests:
 *  - scriptedAgentModel(): a mock language model that picks its reply from
 *    the latest message with simple rules (below), echoing its model id;
 *  - fixtureAgentTools(): in-memory tools with the same shape as the real
 *    ones (a read tool and mutating tools), touching no database.
 *
 * Script (latest user message → model action):
 *   "upcoming" / "list events"          → call list_events
 *   create … event called "<title>"     → call create_event {title}
 *   "draft the event"                   → call create_event with a full draft
 *                                         (cover = the first attached photo)
 *   call it "<title>"                   → the same full draft, retitled
 *   "bad draft"                         → a draft with an impossible start time
 *   "fix the trail"                     → call update_event on the trail session
 *   "two changes"                       → call create_event twice in one step
 *   "check mail"                        → call list_mail (the in-memory mailbox)
 *   "reply to lena"                     → call reply_mail on her conversation
 *   "journal post"                      → call save_journal_post (a draft)
 *   "make a poster"                     → call save_design (an event poster)
 *   "which model"                       → reply with the model id
 *   "crash"                             → the model call fails
 *   anything else                       → a short help reply
 * After tool results arrive, it summarises them in one text reply.
 */

type Prompt = LanguageModelV4CallOptions["prompt"];

const usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 0, text: 0, reasoning: undefined },
};

let callCounter = 0;
const nextCallId = () => `call_e2e_${++callCounter}`;

function text(value: string): LanguageModelV4Content {
  return { type: "text", text: value };
}

function toolCall(toolName: string, input: Record<string, unknown>): LanguageModelV4Content {
  return { type: "tool-call", toolCallId: nextCallId(), toolName, input: JSON.stringify(input) };
}

function lastUserText(prompt: Prompt): string {
  for (let i = prompt.length - 1; i >= 0; i--) {
    const m = prompt[i];
    if (m.role === "user") {
      return m.content.map((p) => (p.type === "text" ? p.text : "")).join(" ");
    }
  }
  return "";
}

type ResultOutput = { type: string; value?: unknown };

function summarise(prompt: Prompt): string {
  const last = prompt.at(-1);
  if (!last || last.role !== "tool") return "Done.";
  const lines: string[] = [];
  for (const part of last.content) {
    if (part.type !== "tool-result") continue;
    const output = part.output as ResultOutput;
    const value = typeof output.value === "string" ? output.value : JSON.stringify(output.value);
    if (output.type === "error-text" && value === DECLINED) {
      lines.push(`Okay, I didn't run ${part.toolName}.`);
    } else if (output.type === "error-text" && value === REPLIED) {
      lines.push("Noted your reply.");
    } else if (output.type.startsWith("error")) {
      lines.push(`${part.toolName} failed: ${value}`);
    } else if (part.toolName === "list_events") {
      const events = JSON.parse(value) as { title: string; slug: string }[];
      lines.push(
        events.length === 0
          ? "There are no upcoming events."
          : `Upcoming events:\n${events.map((e) => `- ${e.title} (/events/${e.slug})`).join("\n")}`,
      );
    } else if (part.toolName === "create_event") {
      const created = JSON.parse(value) as { title: string; slug: string };
      lines.push(`Created **${created.title}**: /events/${created.slug}`);
    } else if (part.toolName === "list_mail") {
      const { lists } = JSON.parse(value) as { lists: { mailbox: string; conversations: { subject: string; unread: boolean }[] }[] };
      lines.push(
        lists
          .map((l) => `${l.mailbox}: ${l.conversations.map((c) => `${c.unread ? "(new) " : ""}${c.subject}`).join("; ") || "empty"}`)
          .join("\n"),
      );
    } else if (part.toolName === "reply_mail") {
      lines.push("Reply sent.");
    } else if (part.toolName === "save_journal_post") {
      const post = JSON.parse(value) as { title: string; admin_url: string };
      lines.push(`Draft saved: **${post.title}** (${post.admin_url})`);
    } else if (part.toolName === "save_design") {
      const design = JSON.parse(value) as { image_path: string };
      lines.push(`Design saved: ${design.image_path}`);
    } else if (part.toolName === "update_event") {
      const updated = JSON.parse(value) as { slug: string };
      lines.push(`Saved: /events/${updated.slug}`);
    } else {
      lines.push(`${part.toolName} done.`);
    }
  }
  return lines.join("\n");
}

function respond(prompt: Prompt, modelId: string): LanguageModelV4Content[] {
  if (prompt.at(-1)?.role === "tool") return [text(summarise(prompt))];

  const message = lastUserText(prompt);
  const lower = message.toLowerCase();
  if (lower.includes("crash")) throw new Error("Scripted model failure (e2e).");
  if (lower.includes("which model")) return [text(`Running on ${modelId}.`)];
  if (lower.includes("two changes")) {
    return [
      text("Two drafts coming up."),
      toolCall("create_event", { title: "Alpha Run" }),
      toolCall("create_event", { title: "Beta Run" }),
    ];
  }
  const cover = parseMessage(message).attachments.find((a) => a.kind === "image")?.path;
  if (lower.includes("draft the event")) return [toolCall("create_event", fullDraft({ cover }))];
  const retitle = message.match(/call it "([^"]+)"/i);
  if (retitle) return [text("Got it, revising."), toolCall("create_event", fullDraft({ title: retitle[1] }))];
  if (lower.includes("bad draft")) return [toolCall("create_event", fullDraft({ start_time: "25:00" }))];
  if (lower.includes("fix the trail")) {
    return [
      text("Two fixes for the trail session."),
      toolCall("update_event", {
        slug: "trail-session-20270109",
        changes: { start_time: "08:00:00", add_to_gallery: [{ src: "/YRC/Events/e2e/trail-2.jpg" }] },
      }),
    ];
  }
  if (lower.includes("check mail")) return [toolCall("list_mail", {})];
  if (lower.includes("reply to lena")) {
    return [
      text("Here's a reply for Lena."),
      toolCall("reply_mail", {
        mailbox: "info",
        thread_id: "thread-1",
        body: "Hi Lena,\n\nYes, bring the team on Saturday. See you at 08:00.\n\nYas Rise",
      }),
    ];
  }
  if (lower.includes("journal post")) {
    return [
      text("Here's a draft for the journal."),
      toolCall("save_journal_post", {
        title: "Long Run Along the Isar",
        slug: "e2e-long-run-along-the-isar",
        excerpt: "Eighteen easy kilometres, a sunrise over the river and coffee after.",
        body: "We met at Reichenbachbrücke at 08:30 and ran **18 km** along the Isar.\n\n## The route\n\n- Out to Großhesseloher Brücke\n- Back on the other bank\n\n> See you next Saturday.",
        tags: ["community", "long run"],
      }),
    ];
  }
  if (lower.includes("make a poster")) {
    return [
      text("Here's the poster."),
      toolCall("save_design", {
        template: "event-poster",
        title: "Sunday\nLong Run",
        details: [
          { label: "Date", value: "Sun 10 Jan" },
          { label: "Meet", value: "08:30 Reichenbachbrücke" },
        ],
        pill: "Free entry",
        caption: "Sunday long run: 18 km along the Isar, all paces. Register on yasrise.run.\n\n#yasrise #runmunich #runclub",
      }),
    ];
  }
  const create = message.match(/event called "([^"]+)"/i);
  if (create) return [toolCall("create_event", { title: create[1] })];
  if (lower.includes("upcoming") || lower.includes("list events")) return [toolCall("list_events", {})];
  return [text('Mock agent. Try "list events" or: create an event called "Test Run".')];
}

export function scriptedAgentModel(modelId: string): LanguageModelV4 {
  return new MockLanguageModelV4({
    provider: "e2e",
    modelId,
    doGenerate: async (options) => {
      const content = respond(options.prompt, modelId);
      const calls = content.some((c) => c.type === "tool-call");
      return {
        content,
        finishReason: { unified: calls ? "tool-calls" : "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
}

/** A complete create_event input, as a model would send it from a dump. */
function fullDraft(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const title = String(overrides.title ?? "Sunrise Trail Morning");
  return {
    title,
    slug: `${slugify(title)}-20270116`,
    excerpt: "Fourteen kilometres of forest trail, then coffee by the lake.",
    cover: "/YRC/Community/IMG_2469.JPG",
    event_date: "2027-01-16",
    location: "Kochel train station",
    city: "Kochel am See",
    category: "Trail run",
    start_time: "8:15",
    duration_minutes: 120,
    meeting_point: "Munich Hbf, platform 27 (07:05 train)\nKochel station (08:00, by car)",
    distance_km: 14,
    capacity: 20,
    overview: "**14 km** of trail on **Saturday 16 January**. **Meet at 08:00** at Kochel station.",
    body: "### Sunrise Trail Morning · Kochel am See\n\nJoin us for **14 km** of forest trail.\n\n## Meet & move\n\n- **08:00** · **Kochel station:** meet the crew.\n- **08:15** · **Let's move:** up into the forest.\n\n> Come for the run. Stay for the coffee.",
    gallery: [{ src: "/YRC/Events/e2e/clip.mp4", type: "video" }],
    ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined)),
  };
}

// ---------------------------------------------------------------------------
// fixture tools (in-memory; reset per server process)
// ---------------------------------------------------------------------------

const fixtureEvents: { title: string; slug: string }[] = [
  { title: "Loop of Love", slug: "loop-of-love" },
  { title: "Track Thursdays", slug: "track-thursdays" },
];

const slugify = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "event";

/** The one event the update fixture edits, as get_event would read it. */
const trailSession: Record<string, unknown> = {
  id: "00000000-0000-4000-8000-00000000e2e1",
  slug: "trail-session-20270109",
  title: "Trail Session",
  excerpt: "Hills and coffee.",
  cover: "/YRC/Events/e2e/trail-1.jpg",
  event_date: "2027-01-09",
  location: "Isar trails",
  city: "Munich",
  category: "trail",
  start_time: "08:30:00",
  meeting_point: "Thalkirchen",
  duration_minutes: 90,
  overview: "**10 km** of trail.",
  body: "## Meet & move\n\n- **08:00** · **Meet:** say hi.",
  gallery: [{ src: "/YRC/Events/e2e/trail-1.jpg", type: "image" }],
};

const E2E_TODAY = "2026-12-01";

export function fixtureAgentTools(): Map<string, LoopTool> {
  const tools: LoopTool[] = [
    {
      name: "list_events",
      description: "List upcoming events.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      mutates: false,
      summarize: () => "List events",
      run: async () => fixtureEvents,
    },
    {
      name: "create_event",
      description: "Create an event.",
      inputSchema: {
        type: "object",
        properties: { title: { type: "string" } },
        required: ["title"],
        additionalProperties: true,
      },
      mutates: true,
      summarize: (input) => `Create event "${String(input.title)}"`,
      // A full draft goes through the real checks and preview (no database).
      prepare: async (input) => {
        if (Object.keys(input).length === 1) return { summary: `Create event "${String(input.title)}"` };
        const draft = draftOf(normalizeEventInput(input, "create").fields);
        const dateLabel = eventDateLabel(draft.event_date, draft.end_date);
        return {
          summary: `Create event “${draft.title}” on ${dateLabel} (/events/${draft.slug})`,
          preview: { kind: "event-create", draft, dateLabel, issues: eventIssues(draft, { today: E2E_TODAY, isNew: true }) },
        };
      },
      run: async (input) => {
        const title = String(input.title ?? "").trim();
        if (!title) throw new Error('"title" is required.');
        const event = { title, slug: typeof input.slug === "string" ? input.slug : slugify(title) };
        fixtureEvents.push(event);
        return event;
      },
    },
    {
      name: "update_event",
      description: "Change an event.",
      inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"], additionalProperties: true },
      mutates: true,
      summarize: (input) => `Update event ${String(input.slug)}`,
      prepare: async (input) => {
        const before = draftFromRow(trailSession);
        const { fields, galleryAdd } = normalizeEventInput(updateChangesOf(input), "update");
        if (galleryAdd) fields.gallery = [...before.gallery, ...galleryAdd];
        const changes = Object.entries(fields)
          .filter(([key, value]) => JSON.stringify((before as unknown as Record<string, unknown>)[key]) !== JSON.stringify(value))
          .map(([field, after]) => ({ field, before: (before as unknown as Record<string, unknown>)[field], after }) as FieldChange);
        const after = { ...before, ...fields };
        return {
          summary: `Update “${before.title}”: ${changes.map((c) => c.field).join(", ")}`,
          preview: {
            kind: "event-update",
            slug: before.slug,
            title: before.title,
            dateLabel: eventDateLabel(before.event_date),
            cover: before.cover,
            changes,
            following: [],
            issues: eventIssues(after, { today: E2E_TODAY }),
          },
        };
      },
      run: async (input) => ({ updated: input.slug, slug: input.slug }),
    },
    // The real mail tools: in test mode mailService() is the in-memory mailbox.
    ...mailTools.map((t) => loopToolOf(t, { seatId: "e2e-seat", admin: { kind: "admin", id: "e2e-user" } })),
    // The real content tools: in test mode their writes are dry runs
    // (src/lib/journal-admin.ts, src/lib/studio/designs.ts).
    ...contentTools.map((t) => loopToolOf(t, { seatId: "e2e-seat", admin: { kind: "admin", id: "e2e-user" } })),
  ];
  return new Map(tools.map((t) => [t.name, t]));
}
