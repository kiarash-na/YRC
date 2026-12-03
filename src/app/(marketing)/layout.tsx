import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { CookieNotice } from "@/components/cookie-notice";
import { TallyOnDemand } from "@/components/tally-on-demand";

/**
 * The public website chrome — header, footer, on-demand Tally loader (the
 * Join form's script loads on the first click, not with the page) and the
 * cookie notice (last in the DOM, so it is also the last tab stop).
 */
export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <TallyOnDemand />
      {/* First tab stop: lets keyboard users jump past the navigation. */}
      <a
        href="#main"
        className="sr-only z-100 rounded-md bg-yrc-accent px-4 py-2 text-body-small font-semibold text-yrc-accent-foreground focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
      >
        Skip to content
      </a>
      <Navbar />
      {children}
      <Footer />
      <CookieNotice />
    </>
  );
}
