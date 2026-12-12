import { NextResponse } from "next/server";
import { z } from "zod";
import { saveCategory } from "@/lib/books/store";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { handleBooks } from "../handle";

// Admin-only: rename an expense category, or add a new one.
//
//   POST /api/admin/books/categories   { code, name }              rename
//   POST /api/admin/books/categories   { code: null, name, basedOn } add

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BODY = z.object({
  code: z.string().max(10).nullable(),
  name: z.string().trim().max(80),
  basedOn: z.string().max(10).nullable().default(null),
});

export function POST(req: Request): Promise<Response> {
  return handleBooks("categories", async () => {
    const code = await saveCategory(supabaseBooksRpc, BODY.parse(await req.json()));
    return NextResponse.json({ code }, { status: 201 });
  });
}
