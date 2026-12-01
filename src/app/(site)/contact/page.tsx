import { LegalView, legalMetadata } from "@/experience/legal/legal-view";

export const generateMetadata = () => legalMetadata("contact");

export default function Page() {
  return <LegalView slug="contact" />;
}
