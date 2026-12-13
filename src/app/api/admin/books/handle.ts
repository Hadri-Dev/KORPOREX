import { NextResponse } from "next/server";
import { z } from "zod";
import { InputError } from "@/lib/books/errors";
import { toCents } from "@/lib/books/money";
import { BooksDatabaseError } from "@/lib/books/supabaseRpc";
import { failResponse, guardSupabaseAdmin } from "../guard";

// Shared wrapper for every K-Books admin route: admin check first, then the
// handler. A problem with what the owner typed comes back as a 400 with a
// message they can read; anything else is logged and returned as a 500.

export async function handleBooks(tag: string, work: () => Promise<Response>): Promise<Response> {
  const blocked = await guardSupabaseAdmin();
  if (blocked) return blocked;
  try {
    return await work();
  } catch (err) {
    if (err instanceof InputError) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof z.ZodError || err instanceof SyntaxError) {
      return NextResponse.json({ error: "Some of the details are missing or not valid" }, { status: 400 });
    }
    if (err instanceof BooksDatabaseError && err.migrationMissing) {
      return NextResponse.json(
        { error: "One-time setup needed: run the newest books file in supabase/migrations in the Supabase SQL Editor." },
        { status: 503 },
      );
    }
    return failResponse(`admin/books/${tag}`, err);
  }
}

/** A dollar amount as typed in a form ("1,234.50"), converted to whole cents. */
export const dollars = z.string().max(20).transform((typed) => toCents(typed));
/** A balance as typed, where a leading minus is allowed ("-250.00"). */
export const signedDollars = z
  .string()
  .max(21)
  .transform((typed) => (typed.trim().startsWith("-") ? -toCents(typed.trim().slice(1)) : toCents(typed)));
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const shortText = z.string().trim().max(200);
export const note = z.string().trim().max(500);
/** What the expense form sends, for a new expense and for a correction alike. */
export const expenseFields = {
  date: isoDate,
  vendor: shortText,
  category: shortText,
  total: dollars,
  tax: dollars,
  paidFrom: shortText,
  note,
};
/**
 * The days of one request to Stripe: a month at most, so the request stays
 * inside its time limit. The page asks for a longer period month by month
 * (monthPieces), so the owner can choose any period.
 */
export const stripeDays = z
  .object({ from: isoDate, to: isoDate })
  .refine(({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 31 * 86_400_000);
export const year = z.coerce.number().int().min(2000).max(2100);
