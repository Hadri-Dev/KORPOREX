import { NextResponse } from "next/server";
import { z } from "zod";
import { isQuarterNumber, quarterOf } from "@/lib/books/hst";
import { markFiled } from "@/lib/books/store";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { torontoDate } from "@/lib/officeRenewalLogic";
import { handleBooks, year } from "../handle";

// Admin-only: lock a quarter after its GST/HST return has been filed with CRA.
//
//   POST /api/admin/books/hst   { year, quarter }
//
// This cannot be undone: the figures are frozen and every entry on the return
// is stamped so it is never counted again.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BODY = z.object({ year, quarter: z.number().refine(isQuarterNumber) });

export function POST(req: Request): Promise<Response> {
  return handleBooks("hst", async () => {
    const body = BODY.parse(await req.json());
    await markFiled(supabaseBooksRpc, quarterOf(body.year, body.quarter), torontoDate());
    return NextResponse.json({ ok: true }, { status: 201 });
  });
}
