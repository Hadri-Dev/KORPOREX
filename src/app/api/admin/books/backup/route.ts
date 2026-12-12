import { NextResponse } from "next/server";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { torontoDate } from "@/lib/officeRenewalLogic";
import { handleBooks } from "../handle";

// Admin-only: every bookkeeping row as one document, for the owner's own copy.
// The receipt files are not in it; the browser fetches each one through
// /api/admin/books/receipts/<id> and packs everything into a single zip.
//
//   GET /api/admin/books/backup

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return handleBooks("backup", async () => {
    const data = await supabaseBooksRpc<Record<string, unknown>>("books_backup", {});
    return NextResponse.json({ company: "Korporex Business Solutions Inc.", takenOn: torontoDate(), ...data });
  });
}
