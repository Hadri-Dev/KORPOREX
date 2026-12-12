import { NextResponse } from "next/server";
import { z } from "zod";
import { replaceExpense } from "@/lib/books/store";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { expenseFields, handleBooks } from "../../handle";

// Admin-only: correct an expense. The old entry is cancelled and the corrected
// one posted in its place; nothing in the records is rewritten.
//
//   PUT /api/admin/books/entries/<id>   { date, vendor, category, total, tax, paidFrom, note }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const BODY = z.object(expenseFields);
const ENTRY_ID = z.coerce.number().int().positive();

export function PUT(req: Request, { params }: Ctx): Promise<Response> {
  return handleBooks("entries/replace", async () => {
    const entryId = ENTRY_ID.parse((await params).id);
    const expense = BODY.parse(await req.json());
    const id = await replaceExpense(supabaseBooksRpc, entryId, {
      date: expense.date,
      vendor: expense.vendor,
      category: expense.category,
      totalCents: expense.total,
      taxCents: expense.tax,
      paidFrom: expense.paidFrom,
      note: expense.note,
    });
    return NextResponse.json({ id });
  });
}
