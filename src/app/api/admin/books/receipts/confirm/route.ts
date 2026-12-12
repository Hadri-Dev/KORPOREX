import { NextResponse } from "next/server";
import { z } from "zod";
import { confirmReceiptUpload } from "@/lib/books/receiptFiles";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { handleBooks } from "../../handle";

// Admin-only: step 2 of uploading a receipt. Checks the file that arrived in
// storage and records it, so it shows up in the "waiting to be entered" list.
//
//   POST /api/admin/books/receipts/confirm   { fileName, sha256 }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Re-reading a 20 MB scan to check its fingerprint can take a few seconds.
export const maxDuration = 60;

const CONFIRM_REQUEST = z.object({
  fileName: z.string().trim().min(1).max(300),
  sha256: z.string(),
});

export function POST(req: Request): Promise<Response> {
  return handleBooks("receipts/confirm", async () => {
    const upload = CONFIRM_REQUEST.parse(await req.json());
    return NextResponse.json(await confirmReceiptUpload(supabaseBooksRpc, upload), { status: 201 });
  });
}
