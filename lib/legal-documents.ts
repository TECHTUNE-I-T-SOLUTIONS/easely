import { supabaseAdmin } from "@/lib/supabase";

export interface LegalDocument {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  body: string;
  category: string;
  status: string;
  version: number;
  effective_at: string;
  published_at: string | null;
  requires_acknowledgement: boolean;
  is_public: boolean;
  sort_order: number;
}

const COLUMNS = [
  "id", "slug", "title", "summary", "body", "category", "status", "version",
  "effective_at", "published_at", "requires_acknowledgement", "is_public", "sort_order",
];

export async function getPublishedLegalDocument(slug: string): Promise<LegalDocument | null> {
  if (!supabaseAdmin) return null;
  const { data, error } = await supabaseAdmin
    .from("legal_documents")
    .select(COLUMNS.join(", "))
    .eq("slug", slug)
    .eq("status", "published")
    .eq("is_public", true)
    .maybeSingle();
  if (error) {
    console.error("[LEGAL][DOCUMENT]", error);
    return null;
  }
  return (data as LegalDocument | null) || null;
}

export async function listPublishedLegalDocuments(): Promise<LegalDocument[]> {
  if (!supabaseAdmin) return [];
  const { data, error } = await supabaseAdmin
    .from("legal_documents")
    .select(COLUMNS.join(", "))
    .eq("status", "published")
    .eq("is_public", true)
    .order("sort_order", { ascending: true })
    .order("title", { ascending: true });
  if (error) {
    console.error("[LEGAL][LIST]", error);
    return [];
  }
  return ((data as unknown as LegalDocument[]) || []);
}

export async function getPendingLegalDocuments(userId: string): Promise<LegalDocument[]> {
  if (!supabaseAdmin) return [];
  const { data, error } = await supabaseAdmin
    .from("legal_documents")
    .select(COLUMNS.join(", "))
    .eq("status", "published")
    .eq("is_public", true)
    .eq("requires_acknowledgement", true)
    .order("effective_at", { ascending: false });
  if (error || !data?.length) return [];

  const documentIds = data.map((item: any) => item.id);
  const { data: accepted } = await supabaseAdmin
    .from("legal_document_acknowledgements")
    .select("document_id, version")
    .eq("user_id", userId)
    .in("document_id", documentIds);
  const acceptedKeys = new Set((accepted || []).map((item: any) => `${item.document_id}:${item.version}`));

  return ((data as unknown as LegalDocument[])).filter(
    (item) => !acceptedKeys.has(`${item.id}:${item.version}`),
  );
}

export async function acknowledgeLegalDocument(userId: string, documentId: string): Promise<boolean> {
  if (!supabaseAdmin) return false;
  const { data: document } = await supabaseAdmin
    .from("legal_documents")
    .select("id, version, status, requires_acknowledgement")
    .eq("id", documentId)
    .eq("status", "published")
    .maybeSingle();
  if (!document || !document.requires_acknowledgement) return false;

  const { error } = await supabaseAdmin
    .from("legal_document_acknowledgements")
    .upsert(
      { user_id: userId, document_id: documentId, version: document.version, source: "app" },
      { onConflict: "user_id,document_id,version", ignoreDuplicates: true },
    );
  return !error;
}
