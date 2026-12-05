import { NotFoundPage } from "@/ui/not-found";

export const metadata = { title: "Not found", robots: { index: false } };

/** Inside the site (e.g. a residence that's gone): the header is already there. */
export default function NotFound() {
  return <NotFoundPage withLogo={false} />;
}
