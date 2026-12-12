import { NextResponse } from "next/server";
import { z } from "zod";
import { voidEntry } from "@/lib/books/store";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { handleBooks, shortText } from "../../../handle";

// Admin-only: cancel an entry. Nothing is deleted; a reversing entry is posted.
//
//   POST /api/admin/books/entries/<id>/void   { reason }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const BODY = z.object({ reason: shortText });
const ENTRY_ID = z.coerce.number().int().positive();

export function POST(req: Request, { params }: Ctx): Promise<Response> {
  return handleBooks("entries/void", async () => {
    const entryId = ENTRY_ID.parse((await params).id);
    const { reason } = BODY.parse(await req.json());
    await voidEntry(supabaseBooksRpc, entryId, reason);
    return NextResponse.json({ ok: true }, { status: 201 });
  });
}
