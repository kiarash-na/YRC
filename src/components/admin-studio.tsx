"use client";

import { Download, LoaderCircle, Save } from "lucide-react";
import { startTransition, useEffect, useId, useMemo, useState } from "react";

import { useRunAction } from "@/components/admin-action-form";
import { MediaUploadField } from "@/components/admin-media-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveDesignAction } from "@/lib/actions/studio";
import { BRAND_FORMATS, BRAND_HASHTAGS, type BrandFormat } from "@/lib/brand";
import { MEDIA_FOLDERS } from "@/lib/media-folders";
import {
  normalizeSpec,
  renderUrl,
  SpecError,
  TEMPLATE_EXAMPLES,
  TEMPLATE_IDS,
  TEMPLATES,
  type DesignSpec,
  type TemplateId,
} from "@/lib/studio/spec";
import { cn } from "@/lib/utils";

/*
 * The Studio editor: pick a template, fill its fields, watch the preview
 * (drawn by /admin/studio/render from the same spec), then save it to the
 * media library with a caption, or download it. The Agent's design_social
 * tool makes the same specs.
 */

const fieldClass =
  "border-input bg-background ring-ring/24 focus-visible:border-ring w-full rounded-lg border px-2.5 py-2 text-sm outline-none focus-visible:ring-2";
const labelClass = "text-caption font-medium";

type Draft = {
  template: TemplateId;
  format: BrandFormat;
  title: string;
  titleStyle: string;
  photo: string;
  number: string;
  partner: string;
  meta: string[];
  details: { label: string; value: string }[];
  pill: string;
  items: { day: string; title: string; place: string }[];
  kicker: string;
  text: string;
  highlight: string;
  paper: boolean;
  yellow: boolean;
};

const pad = <T,>(list: readonly T[] | undefined, n: number, empty: () => T): T[] =>
  Array.from({ length: n }, (_, i) => list?.[i] ?? empty());

function draftOf(input: Partial<DesignSpec> & { template: TemplateId }): Draft {
  return {
    template: input.template,
    format: input.format ?? "post",
    title: input.title ?? "",
    titleStyle: input.titleStyle ?? "",
    photo: input.photo ?? "",
    number: input.number ?? "",
    partner: input.partner ?? "",
    meta: pad(input.meta, 3, () => ""),
    details: pad(input.details, 4, () => ({ label: "", value: "" })),
    pill: input.pill ?? "",
    items: pad(input.items, 5, () => ({ day: "", title: "", place: "" })).map((i) => ({ place: "", ...i })),
    kicker: input.kicker ?? "",
    text: input.text ?? "",
    highlight: input.highlight ?? "",
    paper: input.paper ?? false,
    yellow: input.yellow ?? true,
  };
}

/** The draft as a spec input: only the template's own fields, blanks dropped. */
function specInput(d: Draft): Record<string, unknown> {
  const uses = new Set<string>(TEMPLATES[d.template].fields);
  const out: Record<string, unknown> = { template: d.template, format: d.format, title: d.title, yellow: d.yellow };
  if (d.titleStyle && uses.has("titleStyle")) out.titleStyle = d.titleStyle;
  if (uses.has("photo") && d.photo.trim()) out.photo = d.photo.trim();
  if (uses.has("number")) out.number = d.number;
  if (uses.has("partner")) out.partner = d.partner;
  if (uses.has("meta")) out.meta = d.meta.filter((m) => m.trim());
  if (uses.has("details")) out.details = d.details.filter((r) => r.label.trim() && r.value.trim());
  if (uses.has("pill")) out.pill = d.pill;
  if (uses.has("items")) out.items = d.items.filter((r) => r.day.trim() && r.title.trim());
  if (uses.has("kicker")) out.kicker = d.kicker;
  if (uses.has("text")) out.text = d.text;
  if (uses.has("highlight")) out.highlight = d.highlight;
  if (uses.has("paper")) out.paper = d.paper;
  return out;
}

export interface StudioEvent {
  id: string;
  title: string;
  date: string;
}

export function StudioEditor({
  initial,
  initialCaption = "",
  initialEventId = null,
  events,
}: {
  initial: Partial<DesignSpec> & { template: TemplateId };
  initialCaption?: string;
  initialEventId?: string | null;
  events: StudioEvent[];
}) {
  const id = useId();
  const run = useRunAction();
  const [draft, setDraft] = useState<Draft>(() => draftOf(initial));
  const [caption, setCaption] = useState(initialCaption);
  const [eventId, setEventId] = useState(initialEventId ?? "");
  const [saving, setSaving] = useState(false);

  const checked = useMemo((): { spec: DesignSpec | null; error: string | null } => {
    try {
      return { spec: normalizeSpec(specInput(draft)), error: null };
    } catch (error) {
      return { spec: null, error: error instanceof SpecError ? error.message : "Check the fields." };
    }
  }, [draft]);

  // The preview follows the fields after a short pause (each change is a render).
  const [preview, setPreview] = useState<string | null>(() => (checked.spec ? renderUrl(checked.spec) : null));
  const [loading, setLoading] = useState(false);
  const target = checked.spec ? renderUrl(checked.spec) : null;
  useEffect(() => {
    if (!target || target === preview) return;
    const timer = setTimeout(() => {
      setLoading(true);
      setPreview(target);
    }, 450);
    return () => clearTimeout(timer);
  }, [target, preview]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const uses = new Set<string>(TEMPLATES[draft.template].fields);
  const { width, height } = BRAND_FORMATS[draft.format];
  const tags = (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;

  function pickTemplate(next: TemplateId) {
    if (next === draft.template) return;
    // Keep what was typed that the next template also uses; start from its example otherwise.
    const example = draftOf(TEMPLATE_EXAMPLES[next] as Partial<DesignSpec> & { template: TemplateId });
    setDraft({ ...example, format: draft.format, ...(draft.photo ? { photo: draft.photo } : {}) });
  }

  function save() {
    if (!checked.spec) return;
    setSaving(true);
    startTransition(async () => {
      await run(() => saveDesignAction(JSON.stringify(checked.spec), caption, eventId || null));
      setSaving(false);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="flex min-w-0 flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>Template</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
            {TEMPLATE_IDS.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={draft.template === t}
                onClick={() => pickTemplate(t)}
                className={cn(
                  "min-h-11 rounded-lg border px-3 py-2 text-left text-body-small",
                  draft.template === t ? "border-foreground bg-foreground text-background" : "border-border bg-background",
                )}
              >
                {TEMPLATES[t].label}
              </button>
            ))}
          </div>
          <p className="text-caption text-muted-foreground">{TEMPLATES[draft.template].description}</p>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-format`} className={labelClass}>Size</label>
            <select id={`${id}-format`} value={draft.format} onChange={(e) => set("format", e.target.value as BrandFormat)} className={cn(fieldClass, "min-h-11 md:min-h-0")}>
              {(Object.keys(BRAND_FORMATS) as BrandFormat[]).map((f) => (
                <option key={f} value={f}>
                  {BRAND_FORMATS[f].label} · {BRAND_FORMATS[f].width}×{BRAND_FORMATS[f].height}
                </option>
              ))}
            </select>
          </div>
          {uses.has("titleStyle") && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-style`} className={labelClass}>Title style</label>
              <select id={`${id}-style`} value={draft.titleStyle} onChange={(e) => set("titleStyle", e.target.value)} className={cn(fieldClass, "min-h-11 md:min-h-0")}>
                <option value="">Template default</option>
                <option value="hollow">Hollow (outline)</option>
                <option value="solid">Solid</option>
                <option value="mix">Mix (solid / hollow lines)</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-title`} className={labelClass}>Title (one line per row, 1–4 rows)</label>
          <textarea id={`${id}-title`} rows={3} value={draft.title} onChange={(e) => set("title", e.target.value)} className={cn(fieldClass, "text-base")} />
        </div>

        {uses.has("photo") && (
          <MediaUploadField
            name="photo"
            label={TEMPLATES[draft.template].needsPhoto ? "Photo" : "Photo (optional: dark grain without one)"}
            defaultValue={draft.photo}
            folder={`${MEDIA_FOLDERS.studio}/photos`}
            onChange={(path) => set("photo", path)}
          />
        )}

        {(uses.has("number") || uses.has("partner") || uses.has("pill")) && (
          <div className="grid gap-4 sm:grid-cols-3">
            {uses.has("number") && <TextField label="Number" value={draft.number} onChange={(v) => set("number", v)} placeholder="#12" />}
            {uses.has("partner") && <TextField label="Partner (× sign-off)" value={draft.partner} onChange={(v) => set("partner", v)} placeholder="Tante Chylla" />}
            {uses.has("pill") && <TextField label="Pill" value={draft.pill} onChange={(v) => set("pill", v)} placeholder="Free entry" />}
          </div>
        )}

        {uses.has("meta") && (
          <fieldset className="flex flex-col gap-1.5">
            <legend className={labelClass}>Top row (up to 3)</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {draft.meta.map((m, i) => (
                <Input key={i} aria-label={`Top row item ${i + 1}`} value={m} onChange={(e) => set("meta", draft.meta.map((x, j) => (j === i ? e.target.value : x)))} />
              ))}
            </div>
          </fieldset>
        )}

        {uses.has("details") && (
          <fieldset className="flex flex-col gap-1.5">
            <legend className={labelClass}>Detail rows (label and value)</legend>
            {draft.details.map((row, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,5fr)] gap-2">
                <Input aria-label={`Row ${i + 1} label`} placeholder={i === 0 ? "Date" : undefined} value={row.label} onChange={(e) => set("details", draft.details.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))} />
                <Input aria-label={`Row ${i + 1} value`} placeholder={i === 0 ? "Sun 10 Jan" : undefined} value={row.value} onChange={(e) => set("details", draft.details.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))} />
              </div>
            ))}
          </fieldset>
        )}

        {uses.has("items") && (
          <fieldset className="flex flex-col gap-1.5">
            <legend className={labelClass}>Runs (day, name, place)</legend>
            {draft.items.map((row, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,3fr)] gap-2">
                <Input aria-label={`Run ${i + 1} day`} placeholder={i === 0 ? "Tue 12" : undefined} value={row.day} onChange={(e) => set("items", draft.items.map((r, j) => (j === i ? { ...r, day: e.target.value } : r)))} />
                <Input aria-label={`Run ${i + 1} name`} placeholder={i === 0 ? "Morning Run" : undefined} value={row.title} onChange={(e) => set("items", draft.items.map((r, j) => (j === i ? { ...r, title: e.target.value } : r)))} />
                <Input aria-label={`Run ${i + 1} place`} placeholder={i === 0 ? "Place" : undefined} value={row.place} onChange={(e) => set("items", draft.items.map((r, j) => (j === i ? { ...r, place: e.target.value } : r)))} />
              </div>
            ))}
          </fieldset>
        )}

        {uses.has("kicker") && <TextField label="Kicker (small line above)" value={draft.kicker} onChange={(v) => set("kicker", v)} />}
        {uses.has("text") && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-text`} className={labelClass}>Text ({draft.text.length}/320)</label>
            <textarea id={`${id}-text`} rows={3} value={draft.text} onChange={(e) => set("text", e.target.value)} className={cn(fieldClass, "text-base")} />
          </div>
        )}
        {uses.has("highlight") && <TextField label="Highlighted line" value={draft.highlight} onChange={(v) => set("highlight", v)} />}

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {uses.has("paper") && (
            <label className="flex min-h-11 items-center gap-2 text-body-small md:min-h-0">
              <input type="checkbox" checked={draft.paper} onChange={(e) => set("paper", e.target.checked)} className="size-4" /> Paper background
            </label>
          )}
          <label className="flex min-h-11 items-center gap-2 text-body-small md:min-h-0">
            <input type="checkbox" checked={draft.yellow} onChange={(e) => set("yellow", e.target.checked)} className="size-4" /> Yellow accent
          </label>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-border pt-5">
          <label htmlFor={`${id}-caption`} className={labelClass}>
            Caption for Instagram ({caption.length}/2200 · {tags} hashtags)
          </label>
          <textarea id={`${id}-caption`} rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} className={cn(fieldClass, "text-base")} />
          <p className="text-caption text-muted-foreground">A few of: {BRAND_HASHTAGS.join(" ")}</p>
        </div>
        {events.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-event`} className={labelClass}>For event (optional)</label>
            <select id={`${id}-event`} value={eventId} onChange={(e) => setEventId(e.target.value)} className={cn(fieldClass, "min-h-11 md:min-h-0")}>
              <option value="">None</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.date} · {e.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Phones: the preview comes first (and smaller) so changes stay in sight. */}
      <div className="order-first flex min-w-0 flex-col gap-3 lg:sticky lg:top-6 lg:order-last lg:self-start">
        <div
          className="relative mx-auto w-full max-w-64 overflow-hidden rounded-xl border border-border bg-[#181818] sm:max-w-80 lg:max-w-none"
          style={{ aspectRatio: `${width} / ${height}` }}
        >
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- drawn on demand by our own route
            <img
              key={preview}
              src={preview}
              alt="Design preview"
              data-testid="studio-preview"
              width={width}
              height={height}
              onLoad={() => setLoading(false)}
              onError={() => setLoading(false)}
              className="h-full w-full object-contain"
            />
          )}
          {loading && (
            <span className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-caption text-white">
              <LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> Drawing…
            </span>
          )}
        </div>
        <p aria-live="polite" className="text-caption">
          {checked.error ? <span className="text-destructive">{checked.error}</span> : <span className="text-muted-foreground">Preview at {width}×{height}.</span>}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={save} disabled={!checked.spec || saving} className="gap-1.5">
            {saving ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}
            Save to media library
          </Button>
          {checked.spec && (
            <Button render={<a href={`${renderUrl(checked.spec)}&download=1`} download />} nativeButton={false} variant="outline" className="gap-1.5">
              <Download aria-hidden="true" /> Download PNG
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>{label}</label>
      <Input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
