import { PageNotFound } from "@/components/page-not-found";

/** `notFound()` on the public site (an unknown event or journal slug): keeps the navbar and footer. */
export default function NotFound() {
  return <PageNotFound />;
}
