import { NotFoundPage } from "@/ui/not-found";

export const metadata = { title: "Not found", robots: { index: false } };

export default function NotFound() {
  return <NotFoundPage withLogo />;
}
