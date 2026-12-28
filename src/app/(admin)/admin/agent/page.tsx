import { AgentChat } from "@/components/admin-agent";
import { requireAdmin } from "@/lib/admin";

export default async function AdminAgentPage() {
  await requireAdmin();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-h2">Agent</h1>
      <AgentChat />
    </div>
  );
}
