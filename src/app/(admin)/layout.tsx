import type { Metadata } from "next";

import { AdminMobileBar, AdminNav, AdminSidebarFooter } from "@/components/admin-sidebar";
import { Toaster } from "@/components/ui/sonner";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = {
  title: "Admin — YRC",
};

/** Never in the page cache: every page here is made for one person. */
export const dynamic = "force-dynamic";

/**
 * Admin area: separate chrome from the website. requireAdmin() 404s anyone
 * whose Strava athlete ID isn't linked to an admin seat. The Toaster shows
 * admin action feedback (see src/components/admin-action-form.tsx); it sits
 * in the layout so toasts survive client-side navigation between pages.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdmin();

  return (
    <div className="yrc-admin flex min-h-svh flex-1 bg-muted">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col gap-6 border-r border-border bg-background p-4 md:flex">
        <p className="px-3 text-h3 font-bold tracking-tight">
          YRC <span className="text-caption font-medium text-muted-foreground">admin</span>
        </p>
        <div className="flex-1">
          <AdminNav />
        </div>
        <AdminSidebarFooter />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone/tablet top bar: every section behind one Menu button */}
        <AdminMobileBar />
        <main className="flex-1 p-4 md:p-8">{children}</main>
      </div>
      <Toaster />
    </div>
  );
}
