import { NextResponse } from "next/server";
import { readStripeActivity } from "@/lib/books/stripeActivity";
import { importStripe, safeToAutoImport, stripeSpan } from "@/lib/books/stripeImport";
import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { torontoDate } from "@/lib/officeRenewalLogic";

// Daily K-Books run, triggered by the Vercel cron in vercel.json: brings the
// last days of Stripe sales, refunds and payouts into the books so the owner
// does not have to. Only items that need no judgment are added (see
// safeToAutoImport): nothing before the books' start date, and no payment
// whose tax could not be read. Those wait on the Sales tab for the owner.
//
// Reading the same days again is harmless: an item already in the books is
// skipped. The overlap covers a run that failed or was missed.
//
// No email is sent, on purpose: the owner asked not to be mailed for routine
// events. The result is in the function log.
//
// Vercel sends `Authorization: Bearer $CRON_SECRET`; anything else is refused.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const OVERLAP_DAYS = 10;

export async function GET(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET not set" }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const to = torontoDate();
    const from = torontoDate(new Date(Date.now() - OVERLAP_DAYS * 86_400_000));
    const { fromUnix, toUnix } = stripeSpan(from, to);
    const added = await importStripe(supabaseBooksRpc, await readStripeActivity(fromUnix, toUnix), safeToAutoImport);
    return NextResponse.json({ ok: true, from, to, added });
  } catch (err) {
    console.error("[cron/books-stripe] failed:", err);
    return NextResponse.json({ error: "import failed" }, { status: 500 });
  }
}
