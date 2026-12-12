import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import type { StripeActivity, StripeChargeFacts } from "./stripeImport";

// Server-only: reads payments, refunds and payouts from Stripe for a span of
// time and reduces them to the few facts the books need (stripeImport.ts).
// Read-only: nothing here changes anything in Stripe.

/** A checkout page can sit open for a day before it is paid. */
const CHECKOUT_LEAD_SECONDS = 2 * 86_400;

type Lines = StripeChargeFacts["lines"];

interface SessionFacts {
  lines: Lines;
  customer: string;
  label: string;
}

function sessionFacts(session: Stripe.Checkout.Session): SessionFacts {
  const metadata = session.metadata ?? {};
  return {
    lines: (session.line_items?.data ?? []).map((line) => ({
      name: line.description ?? "",
      amountCents: line.amount_total,
    })),
    customer: metadata.billingName || metadata.customerName || session.customer_details?.name || "",
    label: [metadata.orderRef, metadata.serviceLabel].filter(Boolean).join(" "),
  };
}

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  typeof value === "string" ? value : (value?.id ?? null);

/** What Stripe is holding for Korporex right now, paid out or not, in Canadian cents. */
export async function readStripeBalance(): Promise<number> {
  if (!stripe) throw new Error("Stripe is not configured (STRIPE_SECRET_KEY)");
  const balance = await stripe.balance.retrieve();
  return [...balance.available, ...balance.pending]
    .filter((part) => part.currency === "cad")
    .reduce((total, part) => total + part.amount, 0);
}

export async function readStripeActivity(fromUnix: number, toUnix: number): Promise<StripeActivity> {
  if (!stripe) throw new Error("Stripe is not configured (STRIPE_SECRET_KEY)");
  const client = stripe;
  const span = { gte: fromUnix, lt: toUnix };

  // One pass over the checkouts of the period gives the lines of almost every
  // payment; the few paid from an older checkout are looked up one by one.
  const sessionByIntent = new Map<string, SessionFacts>();
  for await (const session of client.checkout.sessions.list({
    created: { gte: fromUnix - CHECKOUT_LEAD_SECONDS, lt: toUnix },
    status: "complete",
    limit: 100,
    expand: ["data.line_items"],
  })) {
    const intent = idOf(session.payment_intent);
    if (intent) sessionByIntent.set(intent, sessionFacts(session));
  }

  async function sessionFor(intent: string | null): Promise<SessionFacts | null> {
    if (!intent) return null;
    const known = sessionByIntent.get(intent);
    if (known) return known;
    const found = await client.checkout.sessions.list({ payment_intent: intent, limit: 1, expand: ["data.line_items"] });
    const session = found.data[0];
    return session ? sessionFacts(session) : null;
  }

  async function chargeFacts(charge: Stripe.Charge): Promise<StripeChargeFacts | null> {
    const movement = charge.balance_transaction;
    // No balance movement yet means the money has not reached the Stripe balance.
    if (!movement || typeof movement === "string") return null;
    const session = await sessionFor(idOf(charge.payment_intent));
    return {
      id: charge.id,
      created: charge.created,
      amountCents: movement.amount,
      feeCents: movement.fee,
      feeTaxCents: movement.fee_details
        .filter((detail) => detail.type === "tax")
        .reduce((total, detail) => total + detail.amount, 0),
      customer: session?.customer || charge.billing_details.name || charge.billing_details.email || "Stripe customer",
      label: session?.label || charge.description || "",
      lines: charge.currency === "cad" && movement.currency === "cad" ? (session?.lines ?? null) : null,
    };
  }

  const activity: StripeActivity = { charges: [], refunds: [], payouts: [] };

  for await (const charge of client.charges.list({ created: span, limit: 100, expand: ["data.balance_transaction"] })) {
    if (charge.status !== "succeeded") continue;
    const facts = await chargeFacts(charge);
    if (facts) activity.charges.push(facts);
  }

  for await (const refund of client.refunds.list({
    created: span,
    limit: 100,
    expand: ["data.charge.balance_transaction"],
  })) {
    if (refund.status !== "succeeded" || !refund.charge || typeof refund.charge === "string") continue;
    const charge = await chargeFacts(refund.charge);
    if (!charge) continue;
    // The refund is in the charge's currency; the books want Canadian dollars.
    const amountCents =
      refund.currency === "cad" ? refund.amount : Math.round((refund.amount * charge.amountCents) / refund.charge.amount);
    activity.refunds.push({ id: refund.id, created: refund.created, amountCents, charge });
  }

  for await (const payout of client.payouts.list({ arrival_date: span, status: "paid", limit: 100 })) {
    if (payout.currency === "cad") {
      activity.payouts.push({ id: payout.id, arrivalDate: payout.arrival_date, amountCents: payout.amount });
    }
  }

  return activity;
}
