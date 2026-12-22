import { LegalPublicPage } from "../../components/legal-public-page";
import { PrivacyActions } from "./privacy-actions";

export const dynamic = "force-dynamic";
export default function PrivacyPage() {
  return <LegalPublicPage section="privacy"><PrivacyActions /></LegalPublicPage>;
}
