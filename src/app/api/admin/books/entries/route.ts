import { NextResponse } from "next/server";
import { z } from "zod";
import { addExpense, addSale, addTransfer } from "@/lib/books/store";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { dollars, handleBooks, isoDate, note, shortText } from "../handle";

// Admin-only: record an expense, a sale or another money movement.
//
//   POST /api/admin/books/entries   { type: "expense" | "sale" | "transfer", ... }
//
// The business rules (categories, balancing, GST/HST split) live in
// src/lib/books/entries.ts; this route only checks the shape of the request.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ENTRY = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("expense"),
    date: isoDate,
    vendor: shortText,
    category: shortText,
    total: dollars,
    tax: dollars,
    paidFrom: shortText,
    note,
    receiptId: z.number().int().positive().nullable(),
  }),
  z.object({
    type: z.literal("sale"),
    date: isoDate,
    customer: shortText,
    province: shortText,
    subtotal: dollars,
    tax: dollars,
    depositTo: shortText,
    note,
  }),
  z.object({
    type: z.literal("transfer"),
    date: isoDate,
    moveId: shortText,
    amount: dollars,
    note,
  }),
]);

export function POST(req: Request): Promise<Response> {
  return handleBooks("entries", async () => {
    const entry = ENTRY.parse(await req.json());
    const id =
      entry.type === "expense"
        ? await addExpense(supabaseBooksRpc, {
            date: entry.date,
            vendor: entry.vendor,
            category: entry.category,
            totalCents: entry.total,
            taxCents: entry.tax,
            paidFrom: entry.paidFrom,
            note: entry.note,
            receiptId: entry.receiptId,
          })
        : entry.type === "sale"
          ? await addSale(supabaseBooksRpc, {
              date: entry.date,
              customer: entry.customer,
              province: entry.province,
              subtotalCents: entry.subtotal,
              taxCents: entry.tax,
              depositTo: entry.depositTo,
              note: entry.note,
            })
          : await addTransfer(supabaseBooksRpc, {
              date: entry.date,
              moveId: entry.moveId,
              amountCents: entry.amount,
              note: entry.note,
            });
    return NextResponse.json({ id }, { status: 201 });
  });
}
