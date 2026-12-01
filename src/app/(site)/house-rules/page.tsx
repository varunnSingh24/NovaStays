import { LegalView, legalMetadata } from "@/experience/legal/legal-view";

export const generateMetadata = () => legalMetadata("house-rules");

export default function Page() {
  return <LegalView slug="house-rules" />;
}
