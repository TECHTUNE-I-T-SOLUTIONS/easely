import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { acknowledgeLegalDocument } from "@/lib/legal-documents";

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const documentId = String(body?.documentId || "");
    if (!documentId) return NextResponse.json({ error: "documentId is required" }, { status: 400 });

    const ok = await acknowledgeLegalDocument(session.user.id, documentId);
    if (!ok) return NextResponse.json({ error: "Document could not be acknowledged" }, { status: 400 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[LEGAL][API][ACKNOWLEDGE]", error);
    return NextResponse.json({ error: "Failed to record your agreement" }, { status: 500 });
  }
}
