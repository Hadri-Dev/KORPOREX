import { NextResponse } from "next/server";
import { STRIPE_ACCOUNT } from "@/lib/books/chart";
import { InputError } from "@/lib/books/errors";
import { readStripeActivity, readStripeBalance } from "@/lib/books/stripeActivity";
import { isWithin, previewStripe, stripeSpan } from "@/lib/books/stripeImport";
import { accountBalanceOn } from "@/lib/books/store";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { isStripeConfigured } from "@/lib/stripe";
import { torontoDate } from "@/lib/officeRenewalLogic";
import { handleBooks, stripeDays } from "../handle";

// Admin-only: show what happened in Stripe between two days, and which of it
// is already in the books. Reads only; nothing is saved here.
//
//   POST /api/admin/books/stripe   { from, to }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function POST(req: Request): Promise<Response> {
  return handleBooks("stripe", async () => {
    if (!isStripeConfigured()) throw new InputError("Stripe is not connected on this site");
    const days = stripeDays.safeParse(await req.json());
    if (!days.success) throw new InputError("Choose a start and an end date no more than 100 days apart");
    const { from, to } = days.data;

    const { fromUnix, toUnix } = stripeSpan(from, to);
    const [activity, stripeBalanceCents, booksBalanceCents] = await Promise.all([
      readStripeActivity(fromUnix, toUnix),
      readStripeBalance(),
      accountBalanceOn(supabaseBooksRpc, STRIPE_ACCOUNT, torontoDate()),
    ]);
    const items = (await previewStripe(supabaseBooksRpc, activity)).filter(({ item }) => isWithin(item, from, to));
    return NextResponse.json({ items, stripeBalanceCents, booksBalanceCents });
  });
}
