import { notFound } from "next/navigation";
import { LegalPageView } from "@/components/legal-page-view";
import { getPublishedLegalDocument, listPublishedLegalDocuments } from "@/lib/legal-documents"
import { getLegalFallback } from "@/lib/legal-fallback";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Privacy Policy | Charter Keke",
  description: "How Charter Keke collects, uses and protects your information.",
};

export default async function PrivacyPage() {
  const [document, documents] = await Promise.all([
    getPublishedLegalDocument("privacy"),
    listPublishedLegalDocuments(),
  ]);
  const resolved = document || getLegalFallback("privacy");
  if (!resolved) notFound();
  return <LegalPageView document={resolved} others={documents.filter((item) => item.id !== resolved.id)} />;
}
