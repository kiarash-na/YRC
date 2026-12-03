import { PageNotFound } from "@/components/page-not-found";

/** Any URL that matches no route (and `notFound()` outside the groups that have their own). */
export default function NotFound() {
  return <PageNotFound />;
}
