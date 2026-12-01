import Link from "next/link";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import type { LegalDocument } from "@/lib/legal-documents";
import { renderLegalMarkdown } from "@/lib/legal-markdown";

export function LegalPageView({ document, others }: { document: LegalDocument; others: LegalDocument[] }) {
  const updated = document.published_at || document.effective_at;
  const html = renderLegalMarkdown(document.body);

  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="container mx-auto px-4 py-24">
        <div className="mx-auto max-w-4xl">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Charter Keke legal</p>
          <h1 className="mb-4 text-4xl font-bold">{document.title}</h1>
          <p className="mb-10 text-sm text-muted-foreground">
            Version {document.version} · Effective {new Date(updated).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}
          </p>
          {document.summary && <p className="mb-8 rounded-lg border border-border bg-muted/40 p-4 text-sm text-foreground">{document.summary}</p>}
          <article className="legal-content" dangerouslySetInnerHTML={{ __html: html }} />
          {others.length > 0 && (
            <nav className="mt-14 border-t border-border pt-6">
              <p className="mb-3 text-sm font-semibold">Other legal documents</p>
              <div className="flex flex-wrap gap-3">
                {others.map((item) => (
                  <Link key={item.id} href={`/legal/${item.slug}`} className="rounded-full border border-border px-4 py-2 text-sm hover:bg-muted">
                    {item.title}
                  </Link>
                ))}
              </div>
            </nav>
          )}
        </div>
      </div>
      <Footer />
    </main>
  );
}
