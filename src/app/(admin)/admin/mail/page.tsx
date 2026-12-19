import { AdminMail } from "@/components/admin-mail";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/admin";
import { isE2ERequest } from "@/lib/e2e";
import {
  MailError,
  getMailSettings,
  mailConfigured,
  mailService,
  resolveMailbox,
  webhookStatus,
  type MailThread,
} from "@/lib/mail";
import { isMailFolder } from "@/lib/mail-format";
import { SITE_URL } from "@/lib/site";

// Live Resend data on every visit.
export const dynamic = "force-dynamic";

async function settle<T>(promise: Promise<T>): Promise<{ data: T | null; error: string | null }> {
  try {
    return { data: await promise, error: null };
  } catch (error) {
    if (!(error instanceof MailError)) console.error("Mail page:", error);
    return { data: null, error: error instanceof MailError ? error.message : "Couldn't load from Resend." };
  }
}

export default async function AdminMailPage({
  searchParams,
}: {
  searchParams: Promise<{ box?: string; folder?: string; q?: string; thread?: string; compose?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;

  if (!mailConfigured() && !(await isE2ERequest())) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <h1 className="text-h2">Mail</h1>
        <Card>
          <CardHeader>
            <CardTitle className="text-body font-semibold">Resend isn&apos;t connected</CardTitle>
          </CardHeader>
          <CardContent className="text-body-small text-muted-foreground">
            Set <code>RESEND_API_KEY</code> in this environment to read and send mail here.
          </CardContent>
        </Card>
      </div>
    );
  }

  const service = await mailService();
  const boxes = await settle(service.listMailboxes());
  const mailbox = boxes.data?.length ? await settle(resolveMailbox(service, params.box)) : null;
  const address = mailbox?.data?.address ?? null;
  const folder = isMailFolder(params.folder) ? params.folder : "inbox";
  const query = params.q?.slice(0, 200) ?? "";
  const threadId = params.thread && /^[\w-]{1,100}$/.test(params.thread) ? params.thread : null;

  const [threads, thread, settings, webhook] = await Promise.all([
    address ? settle(service.listThreads(address, { folder, query, limit: 50 })) : null,
    address && threadId ? settle<MailThread>(service.getThread(address, threadId)) : null,
    settle(getMailSettings()),
    settle(webhookStatus(SITE_URL)),
  ]);

  return (
    <AdminMail
      mailboxes={boxes.data ?? []}
      loadError={boxes.error ?? mailbox?.error ?? threads?.error ?? null}
      address={address}
      folder={folder}
      query={query}
      threads={threads?.data?.threads ?? []}
      hasMore={threads?.data?.hasMore ?? false}
      thread={thread?.data ?? null}
      threadError={thread?.error ?? null}
      compose={params.compose === "1"}
      notify={address ? (settings.data?.[address]?.notify ?? null) : null}
      signature={address ? (settings.data?.[address]?.signature ?? null) : null}
      webhook={webhook.data}
    />
  );
}
