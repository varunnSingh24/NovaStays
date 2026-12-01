import { LegalView, legalMetadata } from "@/experience/legal/legal-view";

export const generateMetadata = () => legalMetadata("privacy");

export default function Page() {
  return <LegalView slug="privacy" />;
}
