import type Stripe from "stripe";
import { TAX_LINE } from "./books/stripeImport";
import { torontoDate } from "./officeRenewalLogic";

// An invoice for a paid website order, made on request from the order's own
// Stripe record. Nothing is stored: the same order always gives the same
// invoice, numbered by its order reference. The PDF itself is drawn in
// invoicePdf.ts.

export interface InvoiceLine {
  description: string;
  quantity: number;
  amountCents: number;
}

export interface Invoice {
  number: string;
  /** The day the order was paid, Toronto time (YYYY-MM-DD). */
  date: string;
  billTo: { name: string; addressLines: string[]; email: string };
  lines: InvoiceLine[];
  subtotalCents: number;
  taxes: { label: string; amountCents: number }[];
  totalCents: number;
}

export interface BillTo {
  name: string;
  /** As typed by the owner, one line per line. */
  address: string;
}

export class InvoiceError extends Error {}

/** "Tax (13%, ON)" on the checkout becomes a tax row the way an invoice names it. */
function taxLabel(checkoutLine: string): string {
  const [, percent, region, hstPercent] = TAX_LINE.exec(checkoutLine)!;
  if (hstPercent) return `HST ${hstPercent}%`;
  const province = region!.slice(0, 2);
  // Until 2026-12-13 Quebec orders were charged GST and QST as one line.
  if (province === "QC" && Number(percent) > 5) return `GST 5% + QST 9.975% (QC)`;
  return `${["ON", "NB", "NS", "PE", "NL"].includes(province) ? "HST" : "GST"} ${percent}% (${province})`;
}

const COUNTRY_NAMES = new Intl.DisplayNames(["en-CA"], { type: "region" });

/** Stripe gives the country as a two-letter code ("CY"); an invoice spells it out ("Cyprus"). */
function countryName(code: string | null | undefined): string {
  if (!code) return "";
  try {
    return COUNTRY_NAMES.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** The name and address the checkout holds, offered to the owner as a starting point. */
export function defaultBillTo(session: Stripe.Checkout.Session): BillTo {
  const metadata = session.metadata ?? {};
  const address = session.customer_details?.address;
  const cityLine = [address?.city, address?.state, address?.postal_code].filter(Boolean).join(", ");
  return {
    name: metadata.billingName || metadata.customerName || session.customer_details?.name || "",
    address: [address?.line1, address?.line2, cityLine, countryName(address?.country)].filter(Boolean).join("\n"),
  };
}

export function invoiceFromOrder(session: Stripe.Checkout.Session, lineItems: Stripe.LineItem[], billTo: BillTo): Invoice {
  if (session.payment_status !== "paid") throw new InvoiceError("This order has not been paid, so there is nothing to invoice yet.");
  if ((session.currency ?? "cad") !== "cad") throw new InvoiceError("This order was not charged in Canadian dollars.");
  const name = billTo.name.trim();
  if (!name) throw new InvoiceError("Type the name the invoice is made out to.");

  const isTax = (item: Stripe.LineItem) => TAX_LINE.test(item.description ?? "");
  const lines = lineItems
    .filter((item) => !isTax(item))
    .map((item) => ({ description: item.description ?? "Service", quantity: item.quantity ?? 1, amountCents: item.amount_total }));
  const taxes = lineItems.filter(isTax).map((item) => ({ label: taxLabel(item.description!), amountCents: item.amount_total }));
  const sum = (amounts: { amountCents: number }[]) => amounts.reduce((total, row) => total + row.amountCents, 0);
  const totalCents = session.amount_total ?? 0;
  // A document that does not add up to what was charged must never go to a customer.
  if (lines.length === 0 || sum(lines) + sum(taxes) !== totalCents) {
    throw new InvoiceError("The lines of this order do not add up to the amount charged. Open it in Stripe to check.");
  }

  return {
    number: session.metadata?.orderRef || `KPX-${session.id.slice(-10).toUpperCase()}`,
    date: torontoDate(new Date(session.created * 1000)),
    billTo: {
      name,
      addressLines: billTo.address.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 6),
      email: session.customer_details?.email ?? "",
    },
    lines,
    subtotalCents: sum(lines),
    taxes,
    totalCents,
  };
}

