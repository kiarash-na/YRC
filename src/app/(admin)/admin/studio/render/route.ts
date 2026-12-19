import { requireAdmin } from "@/lib/admin";
import { renderDesign } from "@/lib/studio/render";
import { decodeSpec, SpecError } from "@/lib/studio/spec";

export const dynamic = "force-dynamic";

/**
 * GET /admin/studio/render?spec=… — a design drawn as a PNG for the Studio
 * previews, the Agent's design cards and downloads (&download=1). Admins
 * only; the spec travels in the URL (src/lib/studio/spec.ts).
 */
export async function GET(request: Request) {
  await requireAdmin();
  const url = new URL(request.url);
  const value = url.searchParams.get("spec") ?? "";
  if (!value || value.length > 8000) return new Response("Missing design.", { status: 400 });
  try {
    const spec = decodeSpec(value);
    const headers: Record<string, string> = { "Cache-Control": "private, max-age=3600" };
    if (url.searchParams.get("download") === "1") {
      const name = `${spec.template}-${spec.format}.png`;
      headers["Content-Disposition"] = `attachment; filename="${name}"`;
    }
    return await renderDesign(spec, { headers });
  } catch (error) {
    if (error instanceof SpecError) return new Response(error.message, { status: 400 });
    console.error("Studio render:", error);
    return new Response("The design couldn't be drawn.", { status: 500 });
  }
}
