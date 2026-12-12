import { NextResponse } from "next/server";
import { z } from "zod";
import { importCardLines } from "@/lib/books/cardImport";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { dollars, handleBooks, isoDate, shortText } from "../../handle";

// Admin-only: add the statement lines the owner ticked to the books, all or
// none. A line that is already in the books is refused by the database.
//
//   POST /api/admin/books/statements/import   { lines: [...] }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reference = z.string().regex(/^\d{23}$/);
const cents = z.number().int().positive();

const LINE = z.discriminatedUnion("type", [
  z.object({
    type: z.enum(["charge", "refund"]),
    reference,
    date: isoDate,
    statementDescription: shortText,
    vendor: shortText,
    category: shortText,
    totalCents: cents,
    tax: dollars,
    foreignAmount: z.string().regex(/^[A-Z]{3} [\d,.]+$/).nullable(),
  }),
  z.object({ type: z.literal("payment"), reference, date: isoDate, amountCents: cents }),
]);

const BODY = z.object({ lines: z.array(LINE).min(1).max(500) });

export function POST(req: Request): Promise<Response> {
  return handleBooks("statements/import", async () => {
    const { lines } = BODY.parse(await req.json());
    const added = await importCardLines(
      supabaseBooksRpc,
      lines.map((line) => (line.type === "payment" ? line : { ...line, taxCents: line.tax })),
    );
    return NextResponse.json({ added }, { status: 201 });
  });
}
