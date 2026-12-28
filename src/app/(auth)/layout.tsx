import type { Metadata } from "next";
import Link from "next/link";

import { LEGAL_LINKS } from "@/components/legal-sections";

export const metadata: Metadata = {
  title: "YRC Members",
};

/** Never in the page cache: every page here is made for one person. */
export const dynamic = "force-dynamic";

/**
 * Bare centered layout for login / profile / check-in — no site chrome, but
 * a permanent legal row (legal notice, privacy, terms, cookies) so the
 * Impressum and the privacy policy are one tap away on every member page.
 * No cookie notice here: /login explains it where you sign in.
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="yrc-member flex min-h-svh flex-1 flex-col bg-muted">
      <main className="flex flex-1 flex-col items-center justify-center p-6">
        {children}
      </main>
      <nav aria-label="Legal" className="px-6 pb-6">
        <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
          {LEGAL_LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="inline-flex min-h-6 items-center py-1 text-caption text-foreground underline-offset-4 hover:underline"
              >
                {link.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
