import { NextResponse } from "next/server";
import { z } from "zod";
import { InputError } from "@/lib/books/errors";
import { readStripeActivity } from "@/lib/books/stripeActivity";
import { importStripe, isWithin, stripeSpan } from "@/lib/books/stripeImport";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { isStripeConfigured } from "@/lib/stripe";
import { dollars, handleBooks, shortText, stripeDays } from "../../handle";

// Admin-only: add the Stripe items the owner ticked to the books, all or none.
// The amounts are read from Stripe again here, never taken from the browser;
// the browser only says which items, and the tax for those Stripe could not
// split.
//
//   POST /api/admin/books/stripe/import   { from, to, references, overrides }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CHOICE = z.object({
  references: z.array(z.string().regex(/^stripe:[A-Za-z0-9_]+$/)).min(1).max(2000),
  overrides: z.record(z.string(), z.object({ province: shortText, tax: dollars })).default({}),
});

export function POST(req: Request): Promise<Response> {
  return handleBooks("stripe/import", async () => {
    if (!isStripeConfigured()) throw new InputError("Stripe is not connected on this site");
    const body: unknown = await req.json();
    const { from, to } = stripeDays.parse(body);
    const { references, overrides } = CHOICE.parse(body);

    const chosen = new Set(references);
    const { fromUnix, toUnix } = stripeSpan(from, to);
    const added = await importStripe(
      supabaseBooksRpc,
      await readStripeActivity(fromUnix, toUnix),
      (item) => chosen.has(item.reference) && isWithin(item, from, to),
      Object.fromEntries(
        Object.entries(overrides).map(([reference, { province, tax }]) => [reference, { province, taxCents: tax }]),
      ),
    );
    return NextResponse.json({ added }, { status: 201 });
  });
}
