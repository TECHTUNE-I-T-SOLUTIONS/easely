import { notFound } from "next/navigation";
import { LegalPageView } from "@/components/legal-page-view";
import { getPublishedLegalDocument, listPublishedLegalDocuments } from "@/lib/legal-documents"
import { getLegalFallback } from "@/lib/legal-fallback";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Cookie Policy | Charter Keke",
  description: "How Charter Keke uses cookies and similar technologies.",
};

export default async function CookiesPage() {
  const [document, documents] = await Promise.all([
    getPublishedLegalDocument("cookies"),
    listPublishedLegalDocuments(),
  ]);
  const resolved = document || getLegalFallback("cookies");
  if (!resolved) notFound();
  return <LegalPageView document={resolved} others={documents.filter((item) => item.id !== resolved.id)} />;
}
