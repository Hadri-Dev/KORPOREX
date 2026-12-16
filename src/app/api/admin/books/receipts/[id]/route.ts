import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteWaitingReceipt, receiptDownloadUrl } from "@/lib/books/receiptFiles";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { handleBooks } from "../../handle";

// Admin-only: open one receipt, or remove one that is still waiting.
//
//   GET    /api/admin/books/receipts/<id>
//   DELETE /api/admin/books/receipts/<id>   (refused once attached to an expense)
//
// Redirects to a signed URL that expires within a minute, so a link copied
// out of the dashboard is useless without the admin session.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const RECEIPT_ID = z.coerce.number().int().positive();

export function GET(_req: Request, { params }: Ctx): Promise<Response> {
  return handleBooks("receipts/id", async () => {
    const url = await receiptDownloadUrl(supabaseBooksRpc, RECEIPT_ID.parse((await params).id));
    if (!url) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.redirect(url, 307);
  });
}

export function DELETE(_req: Request, { params }: Ctx): Promise<Response> {
  return handleBooks("receipts/id", async () => {
    await deleteWaitingReceipt(supabaseBooksRpc, RECEIPT_ID.parse((await params).id));
    return NextResponse.json({ removed: true });
  });
}
