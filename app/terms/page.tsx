import { notFound } from "next/navigation";
import { LegalPageView } from "@/components/legal-page-view";
import { getPublishedLegalDocument, listPublishedLegalDocuments } from "@/lib/legal-documents"
import { getLegalFallback } from "@/lib/legal-fallback";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Terms of Use | Charter Keke",
  description: "The current terms governing your use of Charter Keke.",
};

export default async function TermsPage() {
  const [document, documents] = await Promise.all([
    getPublishedLegalDocument("terms"),
    listPublishedLegalDocuments(),
  ]);
  const resolved = document || getLegalFallback("terms");
  if (!resolved) notFound();
  return <LegalPageView document={resolved} others={documents.filter((item) => item.id !== resolved.id)} />;
}
