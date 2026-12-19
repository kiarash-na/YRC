import type { Metadata } from "next";
import Link from "next/link";
import { Camera, Download, Trash2 } from "lucide-react";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { StudioEditor, type StudioEvent } from "@/components/admin-studio";
import { Image } from "@/components/imagekit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { deleteDesignAction, disconnectInstagramAction, publishDesignAction, updateCaptionAction } from "@/lib/actions/studio";
import { requireAdmin } from "@/lib/admin";
import { BRAND_FORMATS } from "@/lib/brand";
import { isE2ERequest } from "@/lib/e2e";
import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";
import { CALLBACK_PATH, CONNECT_PATH, getConnection, instagramConfigured, type InstagramConnection } from "@/lib/instagram";
import { SITE_URL } from "@/lib/site";
import { DesignError, getDesign, listDesigns, type SavedDesign } from "@/lib/studio/designs";
import { TEMPLATE_EXAMPLES, TEMPLATE_IDS, type DesignSpec, type TemplateId } from "@/lib/studio/spec";

export const metadata: Metadata = { title: "Studio — YRC admin" };
export const dynamic = "force-dynamic";

const fieldClass =
  "border-input bg-background ring-ring/24 focus-visible:border-ring w-full rounded-lg border px-2.5 py-2 text-sm outline-none focus-visible:ring-2";

const OUTCOMES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Instagram is connected." },
  cancelled: { ok: false, text: "Connecting Instagram was cancelled." },
  expired: { ok: false, text: "That Instagram sign-in took too long. Try again." },
  failed: { ok: false, text: "Instagram couldn't be connected. Try again; the server log has the reason." },
  "not-configured": { ok: false, text: "Instagram isn't set up yet: the Meta app keys are missing." },
};

export default async function AdminStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; from?: string; instagram?: string }>;
}) {
  const { admin } = await requireAdmin();
  const params = await searchParams;
  const e2e = await isE2ERequest();

  const [designs, connection, events, from] = await Promise.all([
    listDesigns().then(
      (data) => ({ data, error: null }),
      (error: unknown) => ({ data: [] as SavedDesign[], error: error instanceof DesignError ? error.message : "Couldn't load the designs." }),
    ),
    getConnection(),
    e2e
      ? Promise.resolve([] as StudioEvent[])
      : admin
          .from("events")
          .select("id, title, event_date")
          .order("event_date", { ascending: false })
          .limit(60)
          .then(({ data }) => (data ?? []).map((e) => ({ id: e.id as string, title: e.title as string, date: String(e.event_date).slice(0, 10) }))),
    params.from ? getDesign(params.from) : Promise.resolve(null),
  ]);

  const template: TemplateId = TEMPLATE_IDS.includes(params.template as TemplateId) ? (params.template as TemplateId) : "photo-title";
  const initial = (from?.spec ?? TEMPLATE_EXAMPLES[template]) as Partial<DesignSpec> & { template: TemplateId };
  const outcome = params.instagram ? OUTCOMES[params.instagram] : undefined;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-h2">Studio</h1>
        <p className="max-w-2xl text-body-small text-muted-foreground">
          Instagram posts and stories from code templates that follow the{" "}
          <Link href="/admin/brand" className="underline underline-offset-4">brand</Link>. Or tell the{" "}
          <Link href="/admin/agent" className="underline underline-offset-4">Agent</Link> what you need: it writes the journal post, the captions
          and the designs for an event.
        </p>
      </header>

      {outcome && (
        <p role="status" className={outcome.ok ? "text-body-small text-green-700 dark:text-green-500" : "text-body-small text-destructive"}>
          {outcome.text}
        </p>
      )}

      <section aria-labelledby="studio-new" className="flex flex-col gap-4">
        <h2 id="studio-new" className="text-h3">{from ? "Edit a copy" : "New design"}</h2>
        <StudioEditor key={from?.id ?? template} initial={initial} initialCaption={from?.caption ?? ""} initialEventId={from?.eventId ?? null} events={events} />
      </section>

      <InstagramCard connection={connection} configured={instagramConfigured()} />

      <section aria-labelledby="studio-saved" className="flex flex-col gap-4">
        <h2 id="studio-saved" className="text-h3">Saved designs</h2>
        {designs.error && <p className="text-body-small text-destructive">{designs.error}</p>}
        {!designs.error && designs.data.length === 0 && (
          <p className="text-body-small text-muted-foreground">Nothing saved yet. Saved designs land in the media library under /YRC/Studio.</p>
        )}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {designs.data.map((d) => (
            <DesignCard key={d.id} design={d} canPost={Boolean(connection)} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function DesignCard({ design, canPost }: { design: SavedDesign; canPost: boolean }) {
  const format = BRAND_FORMATS[design.format as keyof typeof BRAND_FORMATS] ?? BRAND_FORMATS.post;
  return (
    <li id={`design-${design.id}`} className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3">
      <div className="relative overflow-hidden rounded-lg bg-[#181818]" style={{ aspectRatio: `${format.width} / ${format.height}` }}>
        <Image src={design.imagePath} alt={design.title} fill sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw" className="object-cover" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body-small font-semibold">{design.title}</span>
        <Badge variant="outline">{format.label}</Badge>
        {design.postedAt && <Badge>On Instagram</Badge>}
      </div>
      <ActionForm action={updateCaptionAction.bind(null, design.id)} className="flex flex-col gap-2">
        <label htmlFor={`caption-${design.id}`} className="text-caption font-medium">Caption</label>
        <textarea id={`caption-${design.id}`} name="caption" rows={3} defaultValue={design.caption} maxLength={2200} className={fieldClass} />
        <SubmitButton variant="outline" className="w-fit">Save caption</SubmitButton>
      </ActionForm>
      <div className="flex flex-wrap gap-2">
        <Button render={<a href={`${IMAGEKIT_URL_ENDPOINT}${encodeURI(design.imagePath)}?ik-attachment=true`} />} nativeButton={false} variant="outline" className="gap-1.5">
          <Download aria-hidden="true" /> Download
        </Button>
        {design.spec && (
          <Button render={<Link href={`/admin/studio?from=${design.id}#studio-new`} />} nativeButton={false} variant="outline">
            Edit a copy
          </Button>
        )}
        {canPost && design.format !== "story" && (
          <ActionForm action={publishDesignAction.bind(null, design.id, "feed")} confirm="Post this design with its caption to Instagram now?">
            <SubmitButton icon={<Camera />}>Post</SubmitButton>
          </ActionForm>
        )}
        {canPost && (
          <ActionForm action={publishDesignAction.bind(null, design.id, "story")} confirm="Post this design as an Instagram story now?">
            <SubmitButton variant="outline">Story</SubmitButton>
          </ActionForm>
        )}
        <ActionForm action={deleteDesignAction.bind(null, design.id)} confirm="Remove this design from the Studio? The image stays in the media library.">
          <SubmitButton variant="ghost" icon={<Trash2 />} aria-label={`Remove ${design.title}`} />
        </ActionForm>
      </div>
      <p className="text-caption break-all text-muted-foreground">{design.imagePath}</p>
    </li>
  );
}

function InstagramCard({ connection, configured }: { connection: InstagramConnection | null; configured: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-body font-semibold">
          <Camera className="size-4" aria-hidden="true" /> Instagram
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-body-small">
        {connection ? (
          <>
            <p>
              Connected as <strong>@{connection.username}</strong>. The connection renews itself; it would run out on{" "}
              {new Date(connection.tokenExpiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.
            </p>
            <p className="text-muted-foreground">Saved designs can be posted from their card or by the Agent (it always asks first). At most 50 posts a day.</p>
            <ActionForm action={disconnectInstagramAction} confirm="Disconnect Instagram? Posting from here stops until it is connected again.">
              <SubmitButton variant="outline">Disconnect</SubmitButton>
            </ActionForm>
          </>
        ) : configured ? (
          <>
            <p>Connect the YRC Instagram account (a professional account) to post designs and stories from here.</p>
            <Button render={<a href={CONNECT_PATH} />} nativeButton={false} className="w-fit">
              Connect Instagram
            </Button>
          </>
        ) : (
          <>
            <p>Not set up yet. To post from the dashboard:</p>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-muted-foreground">
              <li>Make the Instagram account a professional (business or creator) account.</li>
              <li>Create a Meta app with the &ldquo;Instagram API with Instagram login&rdquo; product and add the account as a tester.</li>
              <li>
                Set the redirect URI to <code className="break-all">{SITE_URL}{CALLBACK_PATH}</code>, the deauthorize URL to{" "}
                <code className="break-all">{SITE_URL}/api/instagram/deauthorize</code> and the data deletion URL to{" "}
                <code className="break-all">{SITE_URL}/api/instagram/data-deletion</code>.
              </li>
              <li>Add <code>INSTAGRAM_APP_ID</code> and <code>INSTAGRAM_APP_SECRET</code> to the Vercel project, redeploy, then connect here.</li>
            </ol>
          </>
        )}
      </CardContent>
    </Card>
  );
}
