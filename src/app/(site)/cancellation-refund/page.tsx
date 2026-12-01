import { LegalView, legalMetadata } from "@/experience/legal/legal-view";

export const generateMetadata = () => legalMetadata("cancellation-refund");

export default function Page() {
  return <LegalView slug="cancellation-refund" />;
}
