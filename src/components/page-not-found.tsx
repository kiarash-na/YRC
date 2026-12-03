import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The 404 body of the public site: `app/not-found.tsx` (any unknown URL) and
 * `app/(marketing)/not-found.tsx` (an unknown event or journal slug, shown
 * inside the site's navbar and footer). A Server Component; Next.js answers
 * with status 404 and adds `noindex` itself.
 */
export function PageNotFound() {
  return (
    <main
      id="main"
      className="container flex min-h-[70svh] flex-1 flex-col items-center justify-center gap-5 py-24 text-center"
    >
      <p className="text-caption font-bold tracking-[0.3em] text-muted-foreground uppercase">404</p>
      <h1 className="text-h1 max-w-xl">This page isn&apos;t here</h1>
      <p className="max-w-md text-muted-foreground">
        The link may be old, or the event may have moved. The next runs are on the events page.
      </p>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Link href="/events" className={cn(buttonVariants({ size: "lg" }), "h-12 w-full px-7 sm:w-auto")}>
          See upcoming events
        </Link>
        <Link
          href="/"
          className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 w-full px-7 sm:w-auto")}
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
