"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { reloadForMissingFile } from "@/lib/missing-files";
import { cn } from "@/lib/utils";

/**
 * Error boundary for every page under the root layout. An unexpected error
 * (a failed load, a bug) shows this instead of a blank page; "Try again"
 * re-fetches and re-renders the segment (`retry`, Next.js 16.5). Server
 * errors arrive without their message in production — the digest matches
 * the entry in the logs.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reloadForMissingFile(error);
  }, [error]);

  const digest =
    typeof error === "object" && error !== null && "digest" in error ? String(error.digest ?? "") : "";

  return (
    <main
      id="main"
      className="container flex min-h-[70svh] flex-1 flex-col items-center justify-center gap-5 py-24 text-center"
    >
      <h1 className="text-h1 max-w-xl">Something went wrong</h1>
      <p className="max-w-md text-muted-foreground">
        This page didn&apos;t load. Try again in a moment; if it keeps happening, let us know.
      </p>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Button size="lg" className="h-12 w-full px-7 sm:w-auto" onClick={() => retry()}>
          Try again
        </Button>
        <Link
          href="/"
          className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 w-full px-7 sm:w-auto")}
        >
          Back to home
        </Link>
      </div>
      {digest && <p className="text-caption text-muted-foreground">Reference: {digest}</p>}
    </main>
  );
}
