import { NextResponse } from "next/server";
import { z } from "zod";
import { setOpening } from "@/lib/books/opening";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { handleBooks, isoDate, signedDollars } from "../handle";

// Admin-only: set the starting balances carried over from the old books.
// Saving again replaces them (the earlier set is cancelled, not erased).
//
//   POST /api/admin/books/opening   { date, balances: { "1010": "1,234.56", ... } }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BODY = z.object({ date: isoDate, balances: z.record(z.string().max(10), signedDollars) });

export function POST(req: Request): Promise<Response> {
  return handleBooks("opening", async () => {
    const id = await setOpening(supabaseBooksRpc, BODY.parse(await req.json()));
    return NextResponse.json({ id }, { status: 201 });
  });
}
