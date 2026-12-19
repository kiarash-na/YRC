"use client";

import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import { CalendarDays, Clock, Film, Flag, MapPin, Mountain, Paperclip, Repeat, Route, TriangleAlert, Users } from "lucide-react";

import { Image } from "@/components/imagekit";
import { EVENT_CATEGORY_LABELS, type EventCategory, type EventMedia } from "@/lib/content-shared";
import {
  EVENT_FIELD_LABELS,
  eventDateLabel,
  type ChangePreview,
  type DesignPreview,
  type EmailPreview,
  type InstagramPreview,
  type JournalPreview,
  type EventDraft,
  type FieldChange,
} from "@/lib/agent/event-preview";
import { cn } from "@/lib/utils";

/**
 * Approval cards for the Agent's event changes: a draft of the new event
 * page (create), a before/after list (update), and short cards for copies
 * and deletions, emails, journal posts, Studio designs and Instagram posts.
 * The data comes from the server's checks (src/lib/agent/tools*.ts), so it
 * shows exactly what will be saved or sent.
 */

/** **bold** inside a line. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/** A light Markdown preview: headings, lists, quotes, paragraphs, bold. */
export function MarkdownPreview({ source, className }: { source: string; className?: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      blocks.push(
        <ul key={blocks.length} className="ml-4 list-disc space-y-0.5">
          {list.map((item, i) => (
            <li key={i}>{inline(item)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  for (const raw of source.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").split("\n")) {
    const line = raw.trimEnd();
    const item = line.match(/^\s*[-*]\s+(.*)$/);
    if (item) {
      list.push(item[1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push(
        <p key={blocks.length} className={cn("font-semibold", heading[1].length <= 2 ? "pt-2" : "text-muted-foreground")}>
          {inline(heading[2])}
        </p>,
      );
    } else if (line.startsWith(">")) {
      blocks.push(
        <p key={blocks.length} className="border-l-2 border-border pl-3 italic">
          {inline(line.replace(/^>\s?/, ""))}
        </p>,
      );
    } else {
      blocks.push(<p key={blocks.length}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className={cn("flex flex-col gap-1.5 break-words", className)}>{blocks}</div>;
}

/** A photo, or a video's poster with a film badge; an icon if neither loads. */
export function MediaThumb({
  item,
  className,
  alt = "",
}: {
  item: Pick<EventMedia, "src" | "type" | "poster">;
  className?: string;
  /** Empty when text next to it already names the file. */
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);
  const still = item.type === "video" ? item.poster : item.src;
  return (
    <div className={cn("relative overflow-hidden rounded-md bg-muted", className)}>
      {still && !failed ? (
        <Image src={still} alt={alt} fill sizes="160px" className="object-cover" onError={() => setFailed(true)} />
      ) : (
        <div className="flex h-full items-center justify-center text-muted-foreground">
          <Film className="size-5" aria-hidden="true" />
          {alt && <span className="sr-only">{alt}</span>}
        </div>
      )}
      {item.type === "video" && still && !failed && (
        <span className="absolute right-1 bottom-1 rounded bg-black/60 p-0.5 text-white">
          <Film className="size-3" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <span className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-caption text-muted-foreground">{label}</dt>
        <dd className="text-body-small break-words whitespace-pre-line">{children}</dd>
      </div>
    </div>
  );
}

function Issues({ issues }: { issues: string[] }) {
  if (issues.length === 0) return null;
  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
      <p className="flex items-center gap-1.5 text-caption font-semibold">
        <TriangleAlert className="size-3.5" aria-hidden="true" /> Worth checking (saves anyway)
      </p>
      <ul className="mt-1 ml-4 list-disc text-caption">
        {issues.map((issue) => (
          <li key={issue}>{issue}</li>
        ))}
      </ul>
    </div>
  );
}

const categoryLabel = (c: string) => EVENT_CATEGORY_LABELS[c as EventCategory] ?? c;

function Collapsible({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-lg border border-border">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-caption font-semibold">{title}</summary>
      <div className="border-t border-border px-3 py-2 text-body-small">{children}</div>
    </details>
  );
}

function GalleryStrip({ items, label }: { items: EventMedia[]; label?: string }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {label && <p className="text-caption font-semibold">{label}</p>}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {items.map((item) => (
          <MediaThumb key={item.src} item={item} className="size-16 shrink-0" />
        ))}
      </div>
    </div>
  );
}

/** The new event, laid out like its page. */
function EventDraftCard({ draft, dateLabel, routeKm, issues }: { draft: EventDraft; dateLabel: string; routeKm?: number | null; issues: string[] }) {
  const time = [draft.start_time, draft.duration_minutes ? `${draft.duration_minutes} min` : null].filter(Boolean).join(" · ");
  const distance = [
    draft.distance_km ? `${draft.distance_km} km` : null,
    draft.elevation_gain_m ? `${draft.elevation_gain_m} m up` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-border bg-background" data-testid="event-draft">
      <div className="relative aspect-[16/9] bg-muted">
        {draft.cover && <MediaThumb item={{ src: draft.cover, type: "image" }} className="absolute inset-0 rounded-none" />}
        <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2.5 py-0.5 text-caption font-medium">
          {categoryLabel(draft.category)}
        </span>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <p className="text-caption text-muted-foreground">
            {dateLabel}
            {draft.recurrence === "weekly" ? " · every week" : ""}
          </p>
          <h3 className="text-h4 font-semibold break-words">{draft.title}</h3>
          <p className="text-body-small text-muted-foreground">{draft.excerpt}</p>
          <p className="text-caption text-muted-foreground break-all">/events/{draft.slug}</p>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          {time && <Fact icon={<Clock className="size-4" />} label="Starts · duration">{time}</Fact>}
          <Fact icon={<MapPin className="size-4" />} label="Where">
            {draft.location}, {draft.city}
          </Fact>
          {draft.meeting_point && <Fact icon={<Users className="size-4" />} label="Meeting point">{draft.meeting_point}</Fact>}
          {draft.finish_point && <Fact icon={<Flag className="size-4" />} label="Finish">{draft.finish_point}</Fact>}
          {distance && <Fact icon={<Mountain className="size-4" />} label="Distance">{distance}</Fact>}
          {routeKm !== undefined && (
            <Fact icon={<Route className="size-4" />} label="Route map">
              GPX route{routeKm ? ` · ${routeKm} km` : ""}
            </Fact>
          )}
          <Fact icon={<Users className="size-4" />} label="Spots">
            {draft.capacity ? `${draft.capacity} (then a waitlist)` : "Unlimited"}
          </Fact>
          {draft.end_date && (
            <Fact icon={<CalendarDays className="size-4" />} label="Ends">
              {eventDateLabel(draft.end_date)}
            </Fact>
          )}
          {draft.recurrence === "weekly" && (
            <Fact icon={<Repeat className="size-4" />} label="Repeats">
              Weekly: the next 6 weeks open for sign-up
            </Fact>
          )}
          {draft.registration_url && (
            <Fact icon={<Route className="size-4" />} label="External sign-up">
              {draft.registration_url}
            </Fact>
          )}
        </dl>
        {draft.overview && (
          <div className="rounded-lg bg-muted/60 px-3 py-2">
            <p className="text-caption font-semibold">Overview</p>
            <MarkdownPreview source={draft.overview} className="text-body-small" />
          </div>
        )}
        {draft.body && (
          <Collapsible title="Explore the details">
            <MarkdownPreview source={draft.body} />
          </Collapsible>
        )}
        {(draft.route_notes || draft.what_to_bring || draft.coach_tips) && (
          <Collapsible title="Brief cards">
            <dl className="flex flex-col gap-2">
              {(["route_notes", "what_to_bring", "coach_tips"] as const).map((key) =>
                draft[key] ? (
                  <div key={key}>
                    <dt className="text-caption text-muted-foreground">{EVENT_FIELD_LABELS[key]}</dt>
                    <dd className="whitespace-pre-line">{draft[key]}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </Collapsible>
        )}
        <GalleryStrip items={draft.gallery} label={`Gallery · ${draft.gallery.length}`} />
        <Issues issues={issues} />
      </div>
    </article>
  );
}

const LONG_FIELDS = new Set(["body", "overview", "excerpt", "route_notes", "what_to_bring", "coach_tips", "meeting_point"]);

function plain(field: string, value: unknown): string {
  if (value == null || value === "") {
    if (field === "capacity") return "Unlimited";
    if (field === "recurrence") return "One-off";
    return "—";
  }
  if (field === "event_date" || field === "end_date") return eventDateLabel(String(value));
  if (field === "category") return categoryLabel(String(value));
  if (field === "recurrence") return value === "weekly" ? "Every week" : "One-off";
  if (field === "duration_minutes") return `${value} min`;
  if (field === "distance_km") return `${value} km`;
  if (field === "elevation_gain_m") return `${value} m`;
  return String(value);
}

function ChangeRow({ change }: { change: FieldChange }) {
  const label = EVENT_FIELD_LABELS[change.field] ?? change.field;
  if (change.field === "gallery") {
    const before = (change.before as EventMedia[] | null) ?? [];
    const after = (change.after as EventMedia[] | null) ?? [];
    const added = after.filter((m) => !before.some((b) => b.src === m.src));
    const removed = before.filter((m) => !after.some((a) => a.src === m.src));
    const reordered = !added.length && !removed.length;
    return (
      <li className="flex flex-col gap-2">
        <p className="text-caption font-semibold">
          {label}: {before.length} → {after.length}
          {reordered ? " (new order or captions)" : ""}
        </p>
        <GalleryStrip items={added} label={added.length ? `Added · ${added.length}` : undefined} />
        <GalleryStrip items={removed} label={removed.length ? `Removed · ${removed.length}` : undefined} />
      </li>
    );
  }
  if (change.field === "cover") {
    return (
      <li className="flex flex-col gap-1.5">
        <p className="text-caption font-semibold">{label}</p>
        <div className="flex items-center gap-2">
          {typeof change.before === "string" && change.before && (
            <MediaThumb item={{ src: change.before, type: "image" }} className="size-16 opacity-60" />
          )}
          <span aria-hidden="true">→</span>
          {typeof change.after === "string" && <MediaThumb item={{ src: change.after, type: "image" }} className="size-16" />}
        </div>
      </li>
    );
  }
  if (LONG_FIELDS.has(change.field)) {
    const md = change.field === "body" || change.field === "overview";
    return (
      <li className="flex flex-col gap-1.5">
        <p className="text-caption font-semibold">{label}</p>
        <Collapsible title="New text" open={change.field !== "body"}>
          {md ? <MarkdownPreview source={plain(change.field, change.after)} /> : <p className="whitespace-pre-line">{plain(change.field, change.after)}</p>}
        </Collapsible>
        {change.before != null && change.before !== "" && (
          <Collapsible title="Current text">
            <div className="text-muted-foreground">
              {md ? <MarkdownPreview source={plain(change.field, change.before)} /> : <p className="whitespace-pre-line">{plain(change.field, change.before)}</p>}
            </div>
          </Collapsible>
        )}
      </li>
    );
  }
  return (
    <li className="flex flex-col gap-0.5">
      <p className="text-caption font-semibold">{label}</p>
      <p className="text-body-small break-words">
        <span className="text-muted-foreground line-through">{plain(change.field, change.before)}</span>
        <span aria-hidden="true"> → </span>
        <span className="sr-only"> becomes </span>
        <span className="font-medium">{plain(change.field, change.after)}</span>
      </p>
    </li>
  );
}

export function ChangePreviewCard({ preview }: { preview: ChangePreview }) {
  if (preview.kind === "event-create") {
    return (
      <EventDraftCard
        draft={preview.draft}
        dateLabel={preview.dateLabel}
        routeKm={preview.route?.action === "set" ? preview.route.km : undefined}
        issues={preview.issues}
      />
    );
  }
  if (preview.kind === "event-update") {
    return (
      <article className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3" data-testid="event-changes">
        <div className="flex items-center gap-3">
          {preview.cover && <MediaThumb item={{ src: preview.cover, type: "image" }} className="size-12 shrink-0" />}
          <div className="min-w-0">
            <p className="text-body-small font-semibold break-words">{preview.title}</p>
            <p className="text-caption text-muted-foreground">
              {preview.dateLabel} ·{" "}
              <Link href={`/events/${preview.slug}`} target="_blank" className="underline underline-offset-2">
                /events/{preview.slug}
              </Link>
            </p>
          </div>
        </div>
        <ul className="flex flex-col gap-3">
          {preview.changes.map((change) => (
            <ChangeRow key={change.field} change={change} />
          ))}
        </ul>
        {preview.following.length > 0 && (
          <p className="flex items-start gap-1.5 text-caption text-muted-foreground">
            <Repeat className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            Also for the {preview.following.length} later week{preview.following.length === 1 ? "" : "s"} of this weekly run (dates and registrations stay).
          </p>
        )}
        <Issues issues={preview.issues} />
      </article>
    );
  }
  if (preview.kind === "event-duplicate") {
    return (
      <div className="rounded-lg border border-border bg-background p-3 text-body-small">
        <p className="text-muted-foreground">
          “{preview.from.title}” · {preview.from.dateLabel}
        </p>
        <p>
          <span aria-hidden="true">→ </span>“{preview.to.title}” · <strong>{preview.to.dateLabel}</strong>
        </p>
        <p className="text-caption text-muted-foreground break-all">
          /events/{preview.to.slug} · {preview.to.weekly ? "a new weekly run (6 weeks open)" : "one-off"} · no
          registrations copied
        </p>
      </div>
    );
  }
  if (preview.kind === "email") return <EmailCard preview={preview} />;
  if (preview.kind === "journal") return <JournalCard preview={preview} />;
  if (preview.kind === "design") return <DesignCard preview={preview} />;
  if (preview.kind === "instagram") return <InstagramCard preview={preview} />;
  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-body-small">
      <p className="font-semibold">
        “{preview.title}” · {preview.dateLabel}
      </p>
      <p>
        Deletes the event page{preview.registrations ? `, ${preview.registrations} registration${preview.registrations === 1 ? "" : "s"}` : ""}
        {preview.checkIns ? `, ${preview.checkIns} check-in${preview.checkIns === 1 ? "" : "s"}` : ""} and its QR codes. This can&apos;t be undone.
      </p>
    </div>
  );
}

const EMAIL_MODE = { new: "New email", reply: "Reply", forward: "Forward" } as const;

const POST_FIELD_LABELS: Record<string, string> = {
  title: "title",
  slug: "link",
  excerpt: "excerpt",
  body: "text",
  cover: "cover",
  highlights: "highlights",
  tags: "tags",
  date: "date",
  author: "author",
  event: "event",
  status: "status",
};

/** A journal post as it will be saved: status, cover, title, excerpt and the body. */
function JournalCard({ preview }: { preview: JournalPreview }) {
  const label =
    preview.mode === "create"
      ? preview.status === "published"
        ? "New post · published at once"
        : "New post · draft"
      : preview.status === "published"
        ? preview.wasPublished
          ? "Changes to a published post"
          : "Publishes the post"
        : preview.wasPublished
          ? "Takes the post off the site (draft)"
          : "Changes to a draft";
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3" data-testid="journal-preview">
      <p className="text-caption font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      {preview.cover && (
        <div className="relative aspect-video w-full overflow-hidden rounded-md bg-muted">
          <Image src={preview.cover} alt="" fill sizes="(min-width: 768px) 32rem, 90vw" className="object-cover" />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="text-h3 break-words">{preview.title}</h3>
        <p className="text-caption text-muted-foreground break-all">
          /journal/{preview.slug} · {preview.date} · {preview.author}
          {preview.eventTitle ? ` · for ${preview.eventTitle}` : ""}
        </p>
        {preview.excerpt && <p className="text-body-small text-muted-foreground">{preview.excerpt}</p>}
      </div>
      {preview.changed && (
        <p className="text-caption">
          Changes: {preview.changed.map((k) => POST_FIELD_LABELS[k] ?? k).join(", ")}
        </p>
      )}
      <details className="border-t pt-3" open={preview.mode === "create"}>
        <summary className="flex min-h-11 cursor-pointer items-center text-body-small font-medium md:min-h-0">
          Text ({preview.bodyChars.toLocaleString("en-GB")} characters)
        </summary>
        <MarkdownPreview source={preview.body} className="mt-2" />
      </details>
      {preview.tags.length > 0 && <p className="text-caption text-muted-foreground">Tags: {preview.tags.join(", ")}</p>}
    </article>
  );
}

/** A Studio design, drawn from the spec the Agent chose, and its caption. */
function DesignCard({ preview }: { preview: DesignPreview }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3" data-testid="design-preview">
      <p className="text-caption font-semibold tracking-wide text-muted-foreground uppercase">
        {preview.template} · {preview.format}
        {preview.eventTitle ? ` · ${preview.eventTitle}` : ""}
      </p>
      <div className="relative mx-auto w-full max-w-80 overflow-hidden rounded-md bg-[#181818]" style={{ aspectRatio: `${preview.width} / ${preview.height}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn on demand by /admin/studio/render */}
        <img
          src={preview.imageUrl}
          alt="The design"
          width={preview.width}
          height={preview.height}
          onLoad={() => setState("ready")}
          onError={() => setState("failed")}
          className="h-full w-full object-contain"
        />
        {state !== "ready" && (
          <span className="absolute inset-0 flex items-center justify-center p-4 text-center text-caption text-white/80">
            {state === "loading" ? "Drawing the design…" : "The design couldn't be drawn. Reject it and ask again."}
          </span>
        )}
      </div>
      {preview.caption ? (
        <p className="text-body-small whitespace-pre-wrap break-words border-t pt-3">{preview.caption}</p>
      ) : (
        <p className="text-caption border-t pt-3 text-muted-foreground">No caption.</p>
      )}
      <p className="text-caption text-muted-foreground">
        Saved to the media library (/YRC/Studio) and the{" "}
        <Link href="/admin/studio" className="underline underline-offset-4">Studio</Link>. Nothing is posted yet.
      </p>
    </article>
  );
}

/** A saved design about to go live on Instagram. */
function InstagramCard({ preview }: { preview: InstagramPreview }) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-yrc-accent bg-background p-3" data-testid="instagram-preview">
      <p className="text-caption font-semibold tracking-wide uppercase">
        Posts to {preview.account} {preview.placement === "story" ? "as a story" : "in the feed"}, live at once
      </p>
      <div className="relative mx-auto w-full max-w-64 overflow-hidden rounded-md bg-[#181818]" style={{ aspectRatio: `${preview.width} / ${preview.height}` }}>
        <Image src={preview.imagePath} alt={preview.title} fill sizes="16rem" className="object-cover" />
      </div>
      {preview.caption && <p className="text-body-small whitespace-pre-wrap break-words border-t pt-3">{preview.caption}</p>}
    </article>
  );
}

/** The email exactly as it will go out: sender, recipients, subject and text. */
function EmailCard({ preview }: { preview: EmailPreview }) {
  const rows: [string, string][] = [
    ["From", preview.from],
    ["To", preview.to.join(", ")],
    ...(preview.cc.length ? ([["Cc", preview.cc.join(", ")]] as [string, string][]) : []),
    ...(preview.bcc.length ? ([["Bcc", preview.bcc.join(", ")]] as [string, string][]) : []),
    ["Subject", preview.subject],
  ];
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3" data-testid="email-preview">
      <p className="text-caption font-semibold tracking-wide text-muted-foreground uppercase">{EMAIL_MODE[preview.mode]}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-body-small">
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </Fragment>
        ))}
      </dl>
      {preview.body ? (
        <p className="text-body-small whitespace-pre-wrap break-words border-t pt-3">{preview.body}</p>
      ) : (
        !preview.signature && (
          <p className="text-caption border-t pt-3 text-muted-foreground">No message of its own: just the forwarded email.</p>
        )
      )}
      {preview.signature && (
        <p
          className="text-caption whitespace-pre-wrap break-words border-l-2 border-yrc-accent pl-2 text-muted-foreground"
          data-testid="email-signature"
        >
          {preview.signature}
        </p>
      )}
      {preview.quoting && (
        <p className="text-caption text-muted-foreground break-words">
          {preview.mode === "forward" ? "Forwards" : "Quotes"} {preview.quoting}
        </p>
      )}
      {preview.attachments.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {preview.attachments.map((name) => (
            <li key={name} className="flex items-center gap-1 rounded-md border px-2 py-1 text-caption break-all">
              <Paperclip className="size-3 shrink-0" aria-hidden="true" />
              {name}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
