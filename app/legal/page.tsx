import Link from "next/link";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { listPublishedLegalDocuments } from "@/lib/legal-documents";
import { LEGAL_FALLBACKS } from "@/lib/legal-fallback";

export const dynamic = "force-dynamic";

export default async function LegalIndexPage() {
  const published = await listPublishedLegalDocuments();
  const publishedSlugs = new Set(published.map((item) => item.slug));
  const documents = [...published, ...Object.values(LEGAL_FALLBACKS).filter((item) => !publishedSlugs.has(item.slug))];
  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="container mx-auto px-4 py-24">
        <div className="mx-auto max-w-3xl">
          <h1 className="text-4xl font-bold">Legal documents</h1>
          <p className="mt-3 text-muted-foreground">The current terms, policies and notices that apply to your use of Charter Keke.</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {documents.map((item) => (
              <Link key={item.id} href={`/legal/${item.slug}`} className="rounded-xl border border-border bg-card p-5 transition hover:border-foreground/40">
                <h2 className="font-semibold">{item.title}</h2>
                {item.summary && <p className="mt-2 text-sm text-muted-foreground">{item.summary}</p>}
                <p className="mt-4 text-xs text-muted-foreground">Version {item.version}</p>
              </Link>
            ))}
          </div>
          {documents.length === 0 && <p className="mt-10 text-muted-foreground">No legal documents have been published yet.</p>}
        </div>
      </div>
      <Footer />
    </main>
  );
}
