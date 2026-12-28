import { routeFile } from "@/lib/event-route";

/** GET /routes/<name>.gpx — the route file of an event, from our bucket. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return routeFile(`routes/${(await params).file}`);
}
