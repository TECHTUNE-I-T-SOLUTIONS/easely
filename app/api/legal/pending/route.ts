import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getPendingLegalDocuments } from "@/lib/legal-documents";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const documents = await getPendingLegalDocuments(session.user.id);
    return NextResponse.json(
      { documents },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[LEGAL][API][PENDING]", error);
    return NextResponse.json({ error: "Failed to load legal updates" }, { status: 500 });
  }
}
