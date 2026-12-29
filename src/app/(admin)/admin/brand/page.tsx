import type { Metadata } from "next";
import Link from "next/link";

import { mansalva } from "@/components/brand-fonts";
import { Image } from "@/components/imagekit";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/admin";
import {
  BRAND_COLORS,
  BRAND_DONTS,
  BRAND_DOS,
  BRAND_ELEMENTS,
  BRAND_FONTS,
  BRAND_FORMATS,
  BRAND_HANDLE,
  BRAND_HASHTAGS,
  BRAND_LAYOUT,
  BRAND_VOICE,
} from "@/lib/brand";
import { normalizeSpec, renderUrl, TEMPLATE_EXAMPLES, TEMPLATE_IDS, TEMPLATES } from "@/lib/studio/spec";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Brand — YRC admin" };

/**
 * The mini brand guideline: everything here comes from src/lib/brand.ts,
 * the same rules the Studio templates draw with and the Agent reads.
 */
export default async function AdminBrandPage() {
  await requireAdmin();

  return (
    <div className={cn("mx-auto flex max-w-5xl flex-col gap-8", mansalva.variable)}>
      <header className="flex flex-col gap-2">
        <h1 className="text-h2">Brand</h1>
        <p className="max-w-2xl text-body-small text-muted-foreground">
          The look of everything YRC posts: the running-club template it grew from, the site&apos;s monochrome and one yellow.
          The <Link href="/admin/studio" className="underline underline-offset-4">Studio</Link> templates and the Agent follow these rules.
        </p>
      </header>

      <section aria-labelledby="brand-logo" className="flex flex-col gap-3">
        <h2 id="brand-logo" className="text-h3">Logo</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            { src: "/YRC/Brand/Logo/logo-yellow.png", label: "Yellow on ink", bg: "bg-[#181818]" },
            { src: "/YRC/Brand/Logo/logo-black.png", label: "Black on paper", bg: "bg-[#f6f4f1]" },
          ].map((logo) => (
            <figure key={logo.src} className="flex flex-col gap-2">
              <div className={cn("relative flex aspect-square items-center justify-center rounded-xl border border-border", logo.bg)}>
                <Image src={logo.src} alt="" width={240} height={280} className="h-auto w-1/2" />
              </div>
              <figcaption className="text-caption text-muted-foreground">{logo.label}</figcaption>
            </figure>
          ))}
          <figure className="flex flex-col gap-2">
            <div className="flex aspect-square items-center justify-center rounded-xl border border-border bg-[#181818]">
              <svg viewBox="0 0 234 276" className="w-1/4" aria-hidden="true">
                <path d="M66 3 H158 L231 99 L96 273 H3 L134 99 Z" fill="#fff" />
              </svg>
            </div>
            <figcaption className="text-caption text-muted-foreground">White on photos (drawn in code)</figcaption>
          </figure>
        </div>
      </section>

      <section aria-labelledby="brand-colors" className="flex flex-col gap-3">
        <h2 id="brand-colors" className="text-h3">Colours</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {BRAND_COLORS.map((c) => (
            <li key={c.name} className="flex flex-col overflow-hidden rounded-xl border border-border bg-background">
              <span className="h-16 border-b border-border" style={{ background: c.value }} aria-hidden="true" />
              <span className="flex flex-col gap-1 p-3">
                <span className="text-body-small font-semibold">{c.name}</span>
                <code className="text-caption">{c.value}</code>
                <span className="text-caption text-muted-foreground">{c.use}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="brand-type" className="flex flex-col gap-3">
        <h2 id="brand-type" className="text-h3">Type</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {BRAND_FONTS.map((f) => (
            <Card key={f.name}>
              <CardHeader>
                <CardTitle className="text-body font-semibold">{f.name}</CardTitle>
                <p className="text-caption text-muted-foreground">{f.role}</p>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex min-h-28 items-center overflow-hidden rounded-lg bg-[#181818] px-4 text-white">
                  {f.name === "Mansalva" ? (
                    <span className="flex flex-wrap items-baseline gap-x-3 py-2 text-4xl sm:text-5xl" style={{ fontFamily: "var(--font-marker)" }}>
                      <span>YRC</span>
                      <span style={{ color: "transparent", WebkitTextStroke: "1.5px #fff" }}>Munich</span>
                      <span>#12</span>
                    </span>
                  ) : (
                    <span className="flex flex-col gap-1 uppercase">
                      <span className="text-xs font-bold tracking-widest">Sun 10 Jan · 08:30</span>
                      <span className="text-sm">Reichenbachbrücke, Munich</span>
                    </span>
                  )}
                </div>
                <p className="text-body-small">{f.rules}</p>
                <p className="text-caption text-muted-foreground">{f.note}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="brand-layout" className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h2 id="brand-layout" className="text-h3">Layout</h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-body-small">
            {BRAND_LAYOUT.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <p className="text-caption text-muted-foreground">
            Sizes: {Object.values(BRAND_FORMATS).map((f) => `${f.label} ${f.width}×${f.height}`).join(" · ")}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="text-h3">Pieces</h2>
          <dl className="flex flex-col gap-2 text-body-small">
            {BRAND_ELEMENTS.map((e) => (
              <div key={e.name}>
                <dt className="font-semibold">{e.name}</dt>
                <dd className="text-muted-foreground">{e.how}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="brand-templates" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="brand-templates" className="text-h3">Templates</h2>
          <Link href="/admin/studio" className="flex min-h-11 items-center text-body-small underline underline-offset-4 md:min-h-0">
            Make one in the Studio
          </Link>
        </div>
        <p className="text-body-small text-muted-foreground">
          One poster per event; everything else stays raw: the run photos with a light title.
        </p>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {TEMPLATE_IDS.map((id) => (
            <li key={id} className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- drawn on demand by our own route */}
              <img
                src={renderUrl(normalizeSpec(TEMPLATE_EXAMPLES[id]))}
                alt={`${TEMPLATES[id].label} example`}
                width={1080}
                height={1350}
                loading="lazy"
                className="h-auto w-full rounded-lg border border-border bg-[#181818]"
              />
              <span className="text-body-small font-semibold">{TEMPLATES[id].label}</span>
              <span className="text-caption text-muted-foreground">{TEMPLATES[id].description}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="brand-voice" className="flex flex-col gap-3">
        <h2 id="brand-voice" className="text-h3">Voice</h2>
        <p className="max-w-3xl text-body-small">{BRAND_VOICE.summary}</p>
        <div className="grid gap-3 md:grid-cols-2">
          <RuleList title="Do" items={[...BRAND_VOICE.do, ...BRAND_DOS]} />
          <RuleList title="Don't" items={[...BRAND_VOICE.dont, ...BRAND_DONTS]} />
        </div>
        <p className="text-caption text-muted-foreground">
          Instagram {BRAND_HANDLE} · hashtags, a few per post: {BRAND_HASHTAGS.join(" ")}
        </p>
      </section>
    </div>
  );
}

function RuleList({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-body-small">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
