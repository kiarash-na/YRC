import { cn } from "@/lib/utils";

/**
 * The /terms page (legal notice, privacy, community terms, cookies) — its
 * sections, the anchors other pages link to, and the small typographic
 * pieces the page is written with. Server-safe: no "use client", so the
 * footer, the login page and the page itself can all import from here.
 */

export const LEGAL_SECTIONS = [
  { id: "legal-notice", title: "Legal notice", label: "Impressum" },
  { id: "privacy", title: "Privacy policy", label: "Datenschutzerklärung" },
  { id: "community-terms", title: "Community terms", label: "Nutzungsbedingungen" },
  { id: "cookies", title: "Cookies & storage", label: "Cookies & Speicher" },
] as const;

export type LegalSectionId = (typeof LEGAL_SECTIONS)[number]["id"];

/** Link target for one section of the legal page, e.g. `/terms#privacy`. */
export function legalHref(id: LegalSectionId): string {
  return `/terms#${id}`;
}

/** Footer row (Footer's `legal` prop) and the legal row of the member pages ((auth) layout). */
export const LEGAL_LINKS = [
  { name: "Legal notice", href: legalHref("legal-notice") },
  { name: "Privacy", href: legalHref("privacy") },
  { name: "Terms", href: legalHref("community-terms") },
  { name: "Cookies", href: legalHref("cookies") },
];

const EYEBROW = "text-caption font-bold tracking-[0.3em] text-muted-foreground uppercase";

/**
 * One numbered section: eyebrow (number + German name), h2, body, with a
 * rule above it (the first section drops margin, rule and padding via
 * className). The id is the anchor; scroll-margin keeps the heading clear of
 * the viewport edge (also while <Reveal> still holds the section 28 px low).
 */
export function LegalSection({
  id,
  className,
  children,
}: {
  id: LegalSectionId;
  className?: string;
  children: React.ReactNode;
}) {
  const index = LEGAL_SECTIONS.findIndex((section) => section.id === id);
  const { title, label } = LEGAL_SECTIONS[index];
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={cn("mt-14 scroll-mt-16 border-t border-border pt-14 md:mt-16 md:pt-16", className)}
    >
      <p className={EYEBROW}>
        {String(index + 1).padStart(2, "0")} · <span lang="de">{label}</span>
      </p>
      <h2 id={`${id}-heading`} className="mt-4 text-h3 text-balance md:text-h2">
        {title}
      </h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

/** Sub-heading inside a section. */
export function LegalH3({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-10 text-h4 first:mt-0">{children}</h3>;
}

export function LegalP({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <p className={cn("mt-4 text-body-small text-muted-foreground md:text-body", className)}>
      {children}
    </p>
  );
}

export function LegalList({ children }: { children: React.ReactNode }) {
  return (
    <ul className="mt-4 list-disc space-y-2 pl-6 text-body-small text-muted-foreground marker:text-foreground md:text-body">
      {children}
    </ul>
  );
}

export function LegalItem({ children }: { children: React.ReactNode }) {
  return <li className="pl-1">{children}</li>;
}

/** Emphasis inside muted body copy. */
export function LegalStrong({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-foreground">{children}</strong>;
}

/** "Legal basis: …" line closing a privacy topic. */
export function LegalBasis({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 border-l-2 border-yrc-accent pl-4 text-body-small text-muted-foreground">
      <span className="font-semibold text-foreground">Legal basis:</span> {children}
    </p>
  );
}

/** A highlighted paragraph with a bold lead-in (e.g. the right to object). */
export function LegalCallout({
  id,
  label,
  children,
}: {
  id?: string;
  label: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <p
      id={id}
      className="mt-6 scroll-mt-16 rounded-r-lg border-l-2 border-yrc-accent bg-muted/50 py-3.5 pr-4 pl-4 text-body-small text-muted-foreground sm:pr-5 md:text-body"
    >
      <span className="font-semibold text-foreground">{label}</span> {children}
    </p>
  );
}

export const LEGAL_LINK_CLASS =
  "font-medium text-primary underline underline-offset-4 transition-opacity hover:opacity-75";

/**
 * Name / value rows (cookies, contact details). Stacked on phones, two
 * columns from sm up.
 */
export function LegalFacts({
  rows,
}: {
  rows: readonly { name: React.ReactNode; value: React.ReactNode }[];
}) {
  return (
    <dl className="mt-6 divide-y divide-border rounded-xl border border-border text-body-small">
      {rows.map((row, i) => (
        <div key={i} className="grid gap-1 px-4 py-3.5 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-6 sm:px-5">
          <dt className="font-medium text-foreground [overflow-wrap:anywhere]">{row.name}</dt>
          <dd className="text-muted-foreground">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Inline code-ish name (cookie keys, addresses). */
export function LegalCode({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground [overflow-wrap:anywhere]">
      {children}
    </code>
  );
}
