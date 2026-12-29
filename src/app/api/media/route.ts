import { requireAdmin } from "@/lib/admin";
import { MediaLibraryError, storeUpload } from "@/lib/media-library";

/**
 * PUT /api/media?folder=/YRC/Events&name=run.jpg with the file as the body:
 * an admin's upload into the media library. Streams into the bucket, nothing
 * is held in memory.
 */
export async function PUT(request: Request): Promise<Response> {
  const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  // Only from our own pages.
  if (request.headers.get("origin") !== new URL(request.url).origin) return answer({ error: "Not from here." }, 403);
  try {
    await requireAdmin();
  } catch {
    return answer({ error: "Only admins can upload. Sign in again and retry." }, 403);
  }
  const { searchParams } = new URL(request.url);
  const size = Number(request.headers.get("content-length"));
  if (!request.body || !Number.isSafeInteger(size)) return answer({ error: "The file is empty." }, 400);
  try {
    return answer(await storeUpload(request.body, size, searchParams.get("name") ?? "", searchParams.get("folder") ?? ""));
  } catch (error) {
    if (error instanceof MediaLibraryError) return answer({ error: error.message }, 422);
    console.error("media: upload failed:", error);
    return answer({ error: "Storing the file didn't work. Try again." }, 500);
  }
}
