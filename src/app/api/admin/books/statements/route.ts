import { NextResponse } from "next/server";
import { previewStatement } from "@/lib/books/cardImport";
import { readCardStatement } from "@/lib/books/cardStatement";
import { InputError } from "@/lib/books/errors";
import { STATEMENT_MAX_BYTES, statementRows } from "@/lib/books/statementPdf";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { handleBooks } from "../handle";

// Admin-only: read a credit card statement PDF and return its lines for the
// owner to check. Nothing is saved here, and the PDF itself is not kept.
//
//   POST /api/admin/books/statements   (multipart form, field "file")

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request): Promise<Response> {
  return handleBooks("statements", async () => {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) throw new InputError("Choose the statement PDF first");
    if (file.size > STATEMENT_MAX_BYTES) throw new InputError("That file is larger than 10 MB");

    const statement = readCardStatement(await statementRows(new Uint8Array(await file.arrayBuffer())));
    return NextResponse.json(await previewStatement(supabaseBooksRpc, statement));
  });
}
