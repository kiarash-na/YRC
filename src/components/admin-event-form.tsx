import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { GalleryField } from "@/components/admin-gallery-field";
import { MediaUploadField } from "@/components/admin-media-upload";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";
import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, routeGpxUrl } from "@/lib/content-shared";

interface EventFormProps {
  action: (formData: FormData) => Promise<ActionResult>;
  event?: {
    slug: string;
    title: string;
    excerpt: string;
    cover: string;
    event_date: string;
    end_date: string | null;
    location: string;
    city: string;
    category: string;
    registration_url: string | null;
    recurrence?: string | null;
    start_time?: string | null;
    duration_minutes?: number | null;
    meeting_point?: string | null;
    finish_point?: string | null;
    /** PostgREST may serialize numeric as a string. */
    distance_km?: number | string | null;
    elevation_gain_m?: number | null;
    route_notes?: string | null;
    what_to_bring?: string | null;
    coach_tips?: string | null;
    route_gpx_path?: string | null;
    overview?: string | null;
    gallery?: unknown;
    /** Confirmed spots; null = unlimited (0014). */
    capacity?: number | null;
    body: string;
  };
}

/**
 * Starting point for a new event's "Explore the details" body — the agreed
 * event-page structure (see the trail and technique sessions). Lists whose
 * items start with a **HH:MM** time render as a timeline; the list under a
 * "Pack your kit" / "Bring along" heading renders as a checklist; a closing
 * "> …" line is the sign-off.
 */
const BODY_TEMPLATE = `### YRC Community Session · City · 1 January 2027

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

const labelClass = "text-caption font-medium";
const textareaClass =
  "border-input bg-background ring-ring/24 focus-visible:border-ring w-full rounded-lg border px-2.5 py-2 text-sm outline-none focus-visible:ring-2";

/**
 * Shared create/edit form for events. ActionForm toasts the outcome (and
 * keeps the input when a save fails); without JS it still posts.
 */
export function AdminEventForm({ action, event }: EventFormProps) {
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="title" className={labelClass}>Title</label>
          <Input id="title" name="title" defaultValue={event?.title} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="slug" className={labelClass}>Slug (URL)</label>
          <Input id="slug" name="slug" defaultValue={event?.slug} required pattern="[a-z0-9\-]+" />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="excerpt" className={labelClass}>Excerpt</label>
        <textarea id="excerpt" name="excerpt" rows={2} defaultValue={event?.excerpt} required className={textareaClass} />
      </div>

      <MediaUploadField name="cover" label="Cover image" defaultValue={event?.cover} folder="/YRC/Events" required />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="overview" className={labelClass}>Overview (Markdown)</label>
        <textarea
          id="overview"
          name="overview"
          rows={4}
          defaultValue={event?.overview ?? ""}
          placeholder={"Start your weekend with YRC on **28 November**: 75 minutes of running and drills. **Meet at 07:45**.\nSharpen your technique and enjoy coffee with the crew afterwards."}
          className={textareaClass}
        />
        <p className="text-caption text-muted-foreground">
          Two or three short lines under the at-a-glance icons on the event page. **Bold** the key facts.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="event_date" className={labelClass}>Start date</label>
          <Input id="event_date" name="event_date" type="date" defaultValue={event?.event_date} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="end_date" className={labelClass}>End date (optional)</label>
          <Input id="end_date" name="end_date" type="date" defaultValue={event?.end_date ?? ""} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="location" className={labelClass}>Location</label>
          <Input id="location" name="location" defaultValue={event?.location} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="city" className={labelClass}>City</label>
          <Input id="city" name="city" defaultValue={event?.city} required />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="category" className={labelClass}>Category</label>
          <select
            id="category"
            name="category"
            defaultValue={event?.category ?? "social"}
            className={textareaClass}
          >
            {EVENT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {EVENT_CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="registration_url" className={labelClass}>Registration URL (optional)</label>
          <Input id="registration_url" name="registration_url" type="url" defaultValue={event?.registration_url ?? ""} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="recurrence" className={labelClass}>Recurrence</label>
          <select
            id="recurrence"
            name="recurrence"
            defaultValue={event?.recurrence ?? ""}
            className={textareaClass}
          >
            <option value="">One-off</option>
            <option value="weekly">Weekly — keeps the next 6 weeks open for registration</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="capacity" className={labelClass}>Capacity (optional)</label>
          <Input
            id="capacity"
            name="capacity"
            type="number"
            inputMode="numeric"
            min={1}
            max={10_000}
            step={1}
            placeholder="Unlimited"
            defaultValue={event?.capacity ?? ""}
            aria-describedby="capacity-help"
          />
          <p id="capacity-help" className="text-caption text-muted-foreground">
            Leave blank for unlimited. When full, new sign-ups join the waitlist. Raising it moves
            people up from the waitlist automatically.
          </p>
        </div>
        {event?.recurrence === "weekly" && (
          <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-body-small sm:col-span-2">
            <input type="checkbox" name="apply_to_following" defaultChecked className="mt-1 size-4 accent-foreground" />
            <span>
              Apply these changes to the following weeks too
              <span className="block text-caption text-muted-foreground">
                Every later week of this run gets the same content. Dates, registrations and QR codes stay as they are.
              </span>
            </span>
          </label>
        )}
      </div>

      <fieldset className="flex flex-col gap-4 rounded-xl border border-border p-4">
        <legend className="px-1 text-caption font-medium">Technical brief (all optional)</legend>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="start_time" className={labelClass}>Start time</label>
            <Input id="start_time" name="start_time" type="time" defaultValue={event?.start_time?.slice(0, 5) ?? ""} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="duration_minutes" className={labelClass}>Duration (minutes)</label>
            <Input id="duration_minutes" name="duration_minutes" type="number" min={5} defaultValue={event?.duration_minutes ?? ""} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="meeting_point" className={labelClass}>Meeting point</label>
            <Input id="meeting_point" name="meeting_point" defaultValue={event?.meeting_point ?? ""} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="finish_point" className={labelClass}>Finish point</label>
            <Input id="finish_point" name="finish_point" placeholder="Same as meeting point" defaultValue={event?.finish_point ?? ""} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="distance_km" className={labelClass}>Distance (km)</label>
            <Input id="distance_km" name="distance_km" type="number" step="0.1" min={0} defaultValue={event?.distance_km ?? ""} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="elevation_gain_m" className={labelClass}>Elevation gain (m)</label>
            <Input id="elevation_gain_m" name="elevation_gain_m" type="number" min={0} defaultValue={event?.elevation_gain_m ?? ""} />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="route_gpx" className={labelClass}>
            Route map (GPX file, max 4 MB) — shown as a map on the event page
          </label>
          <Input id="route_gpx" name="route_gpx" type="file" accept=".gpx,application/gpx+xml" />
          {event?.route_gpx_path ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted-foreground">
              <span>
                Current route:{" "}
                <a
                  href={routeGpxUrl(event.route_gpx_path)}
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  download GPX
                </a>{" "}
                — upload a new file to replace it.
              </span>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" name="route_remove" className="size-3.5 accent-primary" />
                Remove route
              </label>
            </div>
          ) : (
            <p className="text-caption text-muted-foreground">
              Leave “Distance” empty to fill it from the GPX track.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="route_notes" className={labelClass}>Route notes</label>
          <textarea id="route_notes" name="route_notes" rows={2} defaultValue={event?.route_notes ?? ""} className={textareaClass} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="what_to_bring" className={labelClass}>What to bring</label>
          <textarea id="what_to_bring" name="what_to_bring" rows={2} defaultValue={event?.what_to_bring ?? ""} className={textareaClass} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="coach_tips" className={labelClass}>Coach tips</label>
          <textarea id="coach_tips" name="coach_tips" rows={2} defaultValue={event?.coach_tips ?? ""} className={textareaClass} />
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="body" className={labelClass}>Explore the details (Markdown)</label>
        <textarea
          id="body"
          name="body"
          rows={16}
          defaultValue={event ? event.body : BODY_TEMPLATE}
          className={`${textareaClass} font-mono text-xs`}
        />
        <p className="text-caption text-muted-foreground">
          Lines like <code>- **07:45** · **Place:** …</code> become a timeline; the list under
          “Pack your kit” or “Bring along” becomes a checklist; a last line starting with{" "}
          <code>&gt;</code> is the sign-off.
        </p>
      </div>

      <GalleryField defaultValue={event?.gallery} folder="/YRC/Events/Gallery" />

      <SubmitButton className="w-fit">
        {event ? "Save changes" : "Create event"}
      </SubmitButton>
    </ActionForm>
  );
}
