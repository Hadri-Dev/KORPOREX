import {
  HST_COLLECTED_ACCOUNT,
  ITC_ACCOUNT,
  ONTARIO_HST_PERCENT,
  PAYMENT_FEES_ACCOUNT,
  QST_COLLECTED_ACCOUNT,
  SALE_REGIONS,
  SERVICE_REVENUE_ACCOUNT,
  STRIPE_ACCOUNT,
  STRIPE_PAYOUT_MOVE,
  type Chart,
} from "./chart";
import { draft, transferEntry, type EntryDraft } from "./entries";
import { InputError } from "./errors";
import { loadChart, type BooksRpc } from "./store";

// Turns what happened in Stripe into entries: each payment becomes a sale
// (revenue, the GST/HST collected, the Stripe fee), each refund the reverse of
// its sale, each payout a movement from the Stripe balance to the RBC account.
// Pure apart from importStripe: the Stripe calls are in stripeActivity.ts, so
// every rule here is tested without Stripe.
//
// The website sends the tax to Stripe as an ordinary line named
// "Tax (13%, ON)" (legal consultations: "HST (13%)"); that line is the only
// record of the split, so it is read back from the line's name. A payment
// whose split cannot be read that way is never guessed silently: it is marked
// as not certain and waits for the owner.

/** Sales, refunds and payouts dated before this are never brought in automatically. */
export const BOOKS_START_DATE = "2027-01-01";

export interface StripeChargeFacts {
  id: string;
  /** Unix seconds. */
  created: number;
  /** In Canadian dollars, as it reached the Stripe balance. */
  amountCents: number;
  /** Everything Stripe kept from this payment, tax on the fee included. */
  feeCents: number;
  /** The GST/HST Stripe charged on its fee, when it charges any. */
  feeTaxCents: number;
  customer: string;
  /** Order reference and service, for the entry's note. */
  label: string;
  /**
   * The checkout lines, or null when they cannot be used: the payment did not
   * come from a website checkout, or it was not charged in Canadian dollars.
   */
  lines: { name: string; amountCents: number }[] | null;
}

export interface StripeRefundFacts {
  id: string;
  created: number;
  amountCents: number;
  charge: StripeChargeFacts;
}

export interface StripePayoutFacts {
  id: string;
  /** The day the money reaches the bank, as Stripe gives it: midnight UTC of that day, in Unix seconds. */
  arrivalDate: number;
  amountCents: number;
}

export interface StripeActivity {
  charges: StripeChargeFacts[];
  refunds: StripeRefundFacts[];
  payouts: StripePayoutFacts[];
}

interface Split {
  province: string;
  subtotalCents: number;
  gstHstCents: number;
  qstCents: number;
  /** False when the tax had to be assumed; the owner checks those. */
  certain: boolean;
}

/** The name every checkout gives its tax line. Also read when an invoice is made (src/lib/invoice.ts). */
export const TAX_LINE = /^(?:Tax \(([\d.]+)%, ([^)]+)\)|HST \(([\d.]+)%\))$/;
const QUEBEC_GST_PERCENT = 5;
const QUEBEC_COMBINED_PERCENT = 14.975;

function assumedOntario(totalCents: number): Split {
  const gstHstCents = Math.round((totalCents * ONTARIO_HST_PERCENT) / (100 + ONTARIO_HST_PERCENT));
  return { province: "ON", subtotalCents: totalCents - gstHstCents, gstHstCents, qstCents: 0, certain: false };
}

export function splitCharge(charge: StripeChargeFacts): Split {
  if (!charge.lines) return assumedOntario(charge.amountCents);
  const linesTotal = charge.lines.reduce((total, line) => total + line.amountCents, 0);
  if (linesTotal !== charge.amountCents) return assumedOntario(charge.amountCents);

  const taxLines = charge.lines.filter((line) => TAX_LINE.test(line.name));
  if (taxLines.length > 1) return assumedOntario(charge.amountCents);
  const taxLine = taxLines[0];
  if (!taxLine) {
    // No tax was charged. The checkout does not record where the customer is.
    return { province: "", subtotalCents: charge.amountCents, gstHstCents: 0, qstCents: 0, certain: true };
  }

  const [, percent, region] = TAX_LINE.exec(taxLine.name)!;
  // "ON, billed outside Canada" is still Ontario HST.
  const province = region ? region.slice(0, 2) : "ON";
  if (!SALE_REGIONS.includes(province)) return assumedOntario(charge.amountCents);

  const taxCents = taxLine.amountCents;
  // Quebec is charged GST and QST in one line. Only the GST share is CRA's.
  const gstHstCents =
    province === "QC" && Number(percent) === QUEBEC_COMBINED_PERCENT
      ? Math.round((taxCents * QUEBEC_GST_PERCENT) / QUEBEC_COMBINED_PERCENT)
      : taxCents;
  return {
    province,
    subtotalCents: charge.amountCents - taxCents,
    gstHstCents,
    qstCents: taxCents - gstHstCents,
    certain: true,
  };
}

export type StripeItem =
  | {
      type: "sale" | "refund";
      reference: string;
      date: string;
      customer: string;
      label: string;
      province: string;
      /** What the customer paid, or got back. Always positive. */
      totalCents: number;
      subtotalCents: number;
      gstHstCents: number;
      qstCents: number;
      feeCents: number;
      feeTaxCents: number;
      certain: boolean;
    }
  | { type: "payout"; reference: string; date: string; amountCents: number };

const TORONTO_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar day in Toronto, which is the day the books go by. */
export function torontoDay(unixSeconds: number): string {
  return TORONTO_DAY.format(new Date(unixSeconds * 1000));
}

/** Everything in the activity as one list, oldest first, ready to show or to record. */
export function stripeItems(activity: StripeActivity): StripeItem[] {
  const items: StripeItem[] = [];
  for (const charge of activity.charges) {
    items.push({
      type: "sale",
      reference: `stripe:${charge.id}`,
      date: torontoDay(charge.created),
      customer: charge.customer,
      label: charge.label,
      totalCents: charge.amountCents,
      feeCents: charge.feeCents,
      feeTaxCents: charge.feeTaxCents,
      ...splitCharge(charge),
    });
  }
  for (const refund of activity.refunds) {
    // A refund gives back the same mix of price and tax as the sale it undoes.
    const sale = splitCharge(refund.charge);
    const share = (cents: number) => Math.round((cents * refund.amountCents) / refund.charge.amountCents);
    const gstHstCents = share(sale.gstHstCents);
    const qstCents = share(sale.qstCents);
    items.push({
      type: "refund",
      reference: `stripe:${refund.id}`,
      date: torontoDay(refund.created),
      customer: refund.charge.customer,
      label: refund.charge.label,
      province: sale.province,
      totalCents: refund.amountCents,
      subtotalCents: refund.amountCents - gstHstCents - qstCents,
      gstHstCents,
      qstCents,
      // Stripe keeps its fee when a payment is refunded.
      feeCents: 0,
      feeTaxCents: 0,
      certain: sale.certain,
    });
  }
  for (const payout of activity.payouts) {
    items.push({
      type: "payout",
      reference: `stripe:${payout.id}`,
      date: new Date(payout.arrivalDate * 1000).toISOString().slice(0, 10),
      amountCents: payout.amountCents,
    });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference));
}

/**
 * The span of Stripe time to read so that every item dated from..to (Toronto
 * days) is inside it. It is wider than those days, so callers keep only the
 * items whose own date is in range (isWithin).
 */
export function stripeSpan(from: string, to: string): { fromUnix: number; toUnix: number } {
  const TORONTO_BEHIND_UTC_AT_MOST = 6 * 3600;
  return {
    fromUnix: Date.parse(`${from}T00:00:00Z`) / 1000,
    toUnix: Date.parse(`${to}T00:00:00Z`) / 1000 + 86_400 + TORONTO_BEHIND_UTC_AT_MOST,
  };
}

export const isWithin = (item: StripeItem, from: string, to: string): boolean => item.date >= from && item.date <= to;

/** The owner's correction to a payment whose tax could not be read. */
export interface SplitOverride {
  province: string;
  taxCents: number;
}

function entryFor(chart: Chart, item: StripeItem, override: SplitOverride | undefined): EntryDraft {
  const source = `Stripe ${item.reference.slice("stripe:".length)}`;
  if (item.type === "payout") {
    if (item.amountCents <= 0) throw new InputError("A payout that took money back from the bank has to be entered by hand");
    return transferEntry(chart, { date: item.date, moveId: STRIPE_PAYOUT_MOVE, amountCents: item.amountCents, note: source });
  }

  let { province, subtotalCents, gstHstCents, qstCents } = item;
  if (override && !item.certain) {
    if (!SALE_REGIONS.includes(override.province)) throw new InputError("Choose the customer's province");
    if (override.taxCents < 0 || override.taxCents >= item.totalCents) {
      throw new InputError("The GST/HST must be less than the total");
    }
    province = override.province;
    gstHstCents = override.taxCents;
    qstCents = 0;
    subtotalCents = item.totalCents - override.taxCents;
  }

  const sign = item.type === "sale" ? 1 : -1;
  const feeBeforeTaxCents = item.feeCents - item.feeTaxCents;
  return draft(chart, {
    date: item.date,
    kind: "sale",
    description: [item.type === "refund" ? "Refund." : "", item.label, source].filter(Boolean).join(" "),
    counterparty: item.customer,
    province,
    postings: [
      { account: STRIPE_ACCOUNT, amountCents: sign * item.totalCents - item.feeCents },
      { account: PAYMENT_FEES_ACCOUNT, amountCents: feeBeforeTaxCents },
      { account: ITC_ACCOUNT, amountCents: item.feeTaxCents },
      { account: SERVICE_REVENUE_ACCOUNT, amountCents: -sign * subtotalCents },
      { account: HST_COLLECTED_ACCOUNT, amountCents: -sign * gstHstCents },
      { account: QST_COLLECTED_ACCOUNT, amountCents: -sign * qstCents },
    ],
  });
}

export interface DaySpan {
  from: string;
  to: string;
}

/**
 * Cuts a period into calendar-month pieces. Stripe is read one piece per
 * request so that any period, a whole year included, stays inside the time a
 * single request is allowed, however many payments it holds.
 */
export function monthPieces({ from, to }: DaySpan): DaySpan[] {
  const pieces: DaySpan[] = [];
  let start = from;
  while (start <= to) {
    const [year, month] = start.split("-").map(Number) as [number, number];
    const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    pieces.push({ from: start, to: monthEnd < to ? monthEnd : to });
    start = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  }
  return pieces;
}

export interface StripePreviewItem {
  item: StripeItem;
  /** Already recorded; it cannot be added twice. */
  inBooks: boolean;
}

/** The totals of a period, shown under "Check Stripe" and at the foot of its Excel file. */
export interface StripeTotals {
  saleCount: number;
  /** What customers paid, tax included. */
  paidCents: number;
  refundCount: number;
  refundedCents: number;
  /** Sales less refunds, before tax. */
  netBeforeTaxCents: number;
  /** GST/HST on sales less refunds. */
  gstHstCents: number;
  qstCents: number;
  feeCents: number;
  payoutCount: number;
  paidOutCents: number;
}

export function stripeTotals(items: StripePreviewItem[]): StripeTotals {
  const totals: StripeTotals = {
    saleCount: 0,
    paidCents: 0,
    refundCount: 0,
    refundedCents: 0,
    netBeforeTaxCents: 0,
    gstHstCents: 0,
    qstCents: 0,
    feeCents: 0,
    payoutCount: 0,
    paidOutCents: 0,
  };
  for (const { item } of items) {
    if (item.type === "payout") {
      totals.payoutCount += 1;
      totals.paidOutCents += item.amountCents;
      continue;
    }
    const sign = item.type === "refund" ? -1 : 1;
    if (item.type === "refund") {
      totals.refundCount += 1;
      totals.refundedCents += item.totalCents;
    } else {
      totals.saleCount += 1;
      totals.paidCents += item.totalCents;
    }
    totals.netBeforeTaxCents += sign * item.subtotalCents;
    totals.gstHstCents += sign * item.gstHstCents;
    totals.qstCents += sign * item.qstCents;
    totals.feeCents += item.feeCents;
  }
  return totals;
}

// Stripe items are remembered by reference in the same table as credit card
// statement lines (books_card_lines, "stripe:" prefix), so the same payment can
// never be recorded twice however often Stripe is read.
export async function previewStripe(rpc: BooksRpc, activity: StripeActivity): Promise<StripePreviewItem[]> {
  const items = stripeItems(activity);
  const known = new Set(
    await rpc<string[]>("books_find_card_lines", { p_references: items.map((item) => item.reference) }),
  );
  return items.map((item) => ({ item, inBooks: known.has(item.reference) }));
}

/**
 * Records the chosen items, all or none, and returns how many were added.
 * Items already in the books are left out rather than refused, so reading the
 * same days again is harmless.
 */
export async function importStripe(
  rpc: BooksRpc,
  activity: StripeActivity,
  choose: (item: StripeItem) => boolean,
  overrides: Record<string, SplitOverride> = {},
): Promise<number> {
  const [chart, preview] = await Promise.all([loadChart(rpc), previewStripe(rpc, activity)]);
  const lines = preview
    .filter(({ item, inBooks }) => !inBooks && choose(item))
    .map(({ item }) => {
      const entry = entryFor(chart, item, overrides[item.reference]);
      return {
        reference: item.reference,
        date: entry.date,
        kind: entry.kind,
        description: entry.description,
        counterparty: entry.counterparty,
        province: entry.province,
        postings: entry.postings,
        rule: null,
      };
    });
  if (lines.length === 0) return 0;
  return rpc<number>("books_import_card_lines", { p_lines: lines });
}

/** What the daily run brings in without anyone looking: only what needs no judgment. */
export function safeToAutoImport(item: StripeItem): boolean {
  if (item.date < BOOKS_START_DATE) return false;
  if (item.type === "payout") return item.amountCents > 0;
  return item.certain;
}
