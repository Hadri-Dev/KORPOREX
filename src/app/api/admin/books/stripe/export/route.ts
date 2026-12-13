import { z } from "zod";
import { buildStripeWorkbook } from "@/lib/books/stripeReport";
import { handleBooks, isoDate, shortText } from "../../handle";

// Admin-only: the list the owner is looking at under "Check Stripe", as an
// Excel file. The page sends the list it already read; reading a whole year
// from Stripe again would not fit in one request. Nothing is saved, and the
// books are never built from this body: it is only laid out as a spreadsheet.
//
//   POST /api/admin/books/stripe/export   { from, to, items }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cents = z.number().int().min(0).max(100_000_000_00);
const reference = z.string().regex(/^stripe:[A-Za-z0-9_]+$/);
const ITEM = z.discriminatedUnion("type", [
  z.object({
    type: z.enum(["sale", "refund"]),
    reference,
    date: isoDate,
    customer: shortText,
    label: z.string().max(500),
    province: shortText,
    totalCents: cents,
    subtotalCents: cents,
    gstHstCents: cents,
    qstCents: cents,
    feeCents: cents,
    feeTaxCents: cents,
    certain: z.boolean(),
  }),
  z.object({ type: z.literal("payout"), reference, date: isoDate, amountCents: z.number().int() }),
]);
const BODY = z.object({
  from: isoDate,
  to: isoDate,
  items: z.array(z.object({ item: ITEM, inBooks: z.boolean() })).max(20_000),
});

export function POST(req: Request): Promise<Response> {
  return handleBooks("stripe/export", async () => {
    const { from, to, items } = BODY.parse(await req.json());
    const workbook = await buildStripeWorkbook({ from, to }, items);
    return new Response(new Uint8Array(workbook), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Cache-Control": "no-store",
      },
    });
  });
}
