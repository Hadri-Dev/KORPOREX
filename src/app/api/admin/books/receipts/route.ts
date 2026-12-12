import { NextResponse } from "next/server";
import { z } from "zod";
import { createReceiptTicket } from "@/lib/books/receiptFiles";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { handleBooks } from "../handle";

// Admin-only: step 1 of uploading a receipt.
//
//   POST /api/admin/books/receipts   { fileName, size, sha256 } -> upload ticket
//
// This route does not receive the file. It returns a one-time ticket and the
// browser uploads straight to Supabase Storage with it, then calls
// /api/admin/books/receipts/confirm. If the same file was uploaded before, it
// says so instead and no ticket is issued.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TICKET_REQUEST = z.object({
  fileName: z.string().trim().min(1).max(300),
  size: z.number().int().nonnegative(),
  sha256: z.string(),
});

export function POST(req: Request): Promise<Response> {
  return handleBooks("receipts", async () => {
    const { size, ...upload } = TICKET_REQUEST.parse(await req.json());
    return NextResponse.json(await createReceiptTicket(supabaseBooksRpc, upload, size));
  });
}
