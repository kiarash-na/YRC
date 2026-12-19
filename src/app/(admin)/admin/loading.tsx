/**
 * Shown the moment an admin link is clicked, while the page renders on the
 * server. It also lets Next prefetch every admin page up to here, so clicks
 * answer at once instead of after the whole page is ready.
 */
export default function AdminLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex animate-pulse flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="h-7 w-48 max-w-full rounded-md bg-foreground/10" />
        <div className="h-4 w-72 max-w-full rounded-md bg-foreground/5" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-xl border border-border bg-background" />
        ))}
      </div>
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 rounded-md bg-foreground/5" />
        ))}
      </div>
    </div>
  );
}
