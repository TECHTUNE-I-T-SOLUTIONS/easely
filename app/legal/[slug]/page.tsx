import { notFound } from "next/navigation";
import { LegalPageView } from "@/components/legal-page-view";
import { getPublishedLegalDocument, listPublishedLegalDocuments } from "@/lib/legal-documents";
import { getLegalFallback } from "@/lib/legal-fallback";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const document = await getPublishedLegalDocument(slug) || getLegalFallback(slug);
  return {
    title: document ? `${document.title} | Charter Keke` : "Legal | Charter Keke",
    description: document?.summary || "Charter Keke legal terms and policies.",
  };
}

export default async function LegalDocumentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const document = await getPublishedLegalDocument(slug) || getLegalFallback(slug);
  if (!document) notFound();

  const documents = await listPublishedLegalDocuments();
  const others = documents.filter((item) => item.id !== document.id);
  return <LegalPageView document={document} others={others} />;
}
