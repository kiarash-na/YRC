import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** `notFound()` in the admin (an event or member that doesn't exist, or no longer does): keeps the admin menu. */
export default function AdminNotFound() {
  return (
    <div className="flex flex-col items-start gap-4 py-10">
      <h1 className="text-h2">Not found</h1>
      <p className="max-w-md text-muted-foreground">
        This event or member doesn&apos;t exist, or was deleted.
      </p>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Link href="/admin/events" className={cn(buttonVariants(), "h-11 w-full sm:h-8 sm:w-auto")}>
          All events
        </Link>
        <Link
          href="/admin/members"
          className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full sm:h-8 sm:w-auto")}
        >
          All members
        </Link>
      </div>
    </div>
  );
}
