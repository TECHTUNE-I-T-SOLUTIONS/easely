import { NextRequest, NextResponse } from "next/server";
import { getPublishedLegalDocument, listPublishedLegalDocuments } from "@/lib/legal-documents";
import { LEGAL_FALLBACKS, getLegalFallback } from "@/lib/legal-fallback";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const slug = request.nextUrl.searchParams.get("slug");
    if (slug) {
      const document = await getPublishedLegalDocument(slug) || getLegalFallback(slug);
      if (!document) return NextResponse.json({ error: "Legal document not found" }, { status: 404 });
      return NextResponse.json(
        { document },
        { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } },
      );
    }

    const published = await listPublishedLegalDocuments();
    const publishedSlugs = new Set(published.map((item) => item.slug));
    const documents = [
      ...published,
      ...Object.values(LEGAL_FALLBACKS).filter((item) => !publishedSlugs.has(item.slug)),
    ];
    return NextResponse.json(
      { documents },
      { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } },
    );
  } catch (error) {
    console.error("[LEGAL][API][DOCUMENTS]", error);
    return NextResponse.json({ error: "Failed to load legal documents" }, { status: 500 });
  }
}
