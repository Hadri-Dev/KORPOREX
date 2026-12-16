import { NextResponse } from "next/server";
import { z } from "zod";
import { closeYear, closedYears, reopenYear } from "@/lib/books/store";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { torontoDate } from "@/lib/officeRenewalLogic";
import { handleBooks, year } from "../handle";

// Admin-only: close a year so nothing dated in it can change, or reopen it.
//
//   GET  /api/admin/books/year-lock                    -> { closedYears: [2027] }
//   POST /api/admin/books/year-lock  { year, closed }  -> { closedYears }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BODY = z.object({ year, closed: z.boolean() });

export function GET(): Promise<Response> {
  return handleBooks("year-lock", async () => NextResponse.json({ closedYears: await closedYears(supabaseBooksRpc) }));
}

export function POST(req: Request): Promise<Response> {
  return handleBooks("year-lock", async () => {
    const body = BODY.parse(await req.json());
    if (body.closed) await closeYear(supabaseBooksRpc, body.year, torontoDate());
    else await reopenYear(supabaseBooksRpc, body.year);
    return NextResponse.json({ closedYears: await closedYears(supabaseBooksRpc) });
  });
}
