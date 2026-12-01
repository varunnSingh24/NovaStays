import { LegalView, legalMetadata } from "@/experience/legal/legal-view";

export const generateMetadata = () => legalMetadata("terms");

export default function Page() {
  return <LegalView slug="terms" />;
}
