import { NextResponse } from "next/server";
import {
  trademarkSearchRequestSchema,
  type TrademarkSearchRequest,
  TRADEMARK_SEARCH,
  trademarkSubtotal,
  trademarkTax,
  getReportTypeLabel,
  rowPrice,
} from "@/lib/trademarkSearch";
import { stripe, getSiteUrl } from "@/lib/stripe";
import { generateOrderRef } from "@/lib/orderRef";
import { CONTACT_ADDRESS, sendMail } from "@/lib/mailer";
import {
  attributionStripeMetadata,
  describeTrafficSource,
  getAttributionFromCookies,
} from "@/lib/attribution";
import { BUSINESS_COOKIE_NAME, verifyBusinessSession } from "@/lib/businessAuth";
import { getBusinessAccountById, recordBusinessOrder } from "@/lib/businessAccounts";

export const runtime = "nodejs";

type Pricing = {
  combinedCount: number;
  deepCount: number;
  subtotal: number;
  taxRate: number;
  taxRegion: string;
  tax: number;
  total: number;
};

function computePricing(
  rows: TrademarkSearchRequest["rows"],
  billingCountry: string,
  billingRegion: string
): Pricing {
  const combinedCount = rows.filter((r) => r.reportType === "trademark_company").length;
  const deepCount = rows.filter((r) => r.reportType === "trademark_80").length;
  const subtotal = trademarkSubtotal(rows);
  const { rate: taxRate, region: taxRegion } = trademarkTax(billingCountry, billingRegion);
  const tax = Math.round(subtotal * taxRate * 100) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;
  return { combinedCount, deepCount, subtotal, taxRate, taxRegion, tax, total };
}

export async function POST(req: Request) {
  let parsed: TrademarkSearchRequest;
  try {
    const body = await req.json();
    parsed = trademarkSearchRequestSchema.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid submission." }, { status: 400 });
  }

  const billing = parsed.billingAddress;
  const pricing = computePricing(parsed.rows, billing.country, billing.region);
  const orderRef = generateOrderRef();
  const customerEmail = parsed.contact.contactEmail;
  const customerName = `${parsed.contact.contactFirstName} ${parsed.contact.contactLastName}`.trim();

  // A signed-in, active business account skips Checkout entirely — the order
  // is recorded against the account and billed on its monthly invoice.
  // past_due/suspended accounts fall through to the normal pay-now flow below.
  const cookieHeader = req.headers.get("cookie");
  const attribution = getAttributionFromCookies(cookieHeader);
  const trafficSource = describeTrafficSource(attribution);
  const bizMatch = cookieHeader?.split("; ").find((c) => c.startsWith(`${BUSINESS_COOKIE_NAME}=`));
  const bizToken = bizMatch?.slice(BUSINESS_COOKIE_NAME.length + 1);
  const bizSession = await verifyBusinessSession(bizToken);
  const businessAccount = bizSession ? await getBusinessAccountById(bizSession.accountId).catch(() => null) : null;

  const namesSummary = parsed.rows
    .map((r) => `${r.proposedName} [${getReportTypeLabel(r.reportType)}]`)
    .join("; ");

  if (businessAccount && businessAccount.status === "active") {
    await sendIntakeEmail({
      payload: parsed,
      pricing,
      orderRef,
      customerEmail,
      customerName,
      trafficSource,
      business: { companyName: businessAccount.companyName },
    }).catch((err) => {
      console.error("[trademark-search-api] business intake email failed:", err);
    });

    await recordBusinessOrder({
      businessAccountId: businessAccount.id,
      orderRef,
      productType: "trademark",
      description: `${TRADEMARK_SEARCH.longLabel} (${parsed.rows.length}): ${namesSummary}`,
      amountCents: Math.round(pricing.total * 100),
    });

    return NextResponse.json({
      url: `${getSiteUrl()}/trademark-search/confirmation?ref=${orderRef}&business=1`,
      orderRef,
    });
  }

  // 1. [PENDING PAYMENT] intake email
  await sendIntakeEmail({ payload: parsed, pricing, orderRef, customerEmail, customerName, trafficSource }).catch(
    (err) => {
      console.error("[trademark-search-api] intake email failed:", err);
    }
  );

  // 2. Stripe Checkout
  if (!stripe) {
    console.warn("[trademark-search-api] STRIPE_SECRET_KEY not set — skipping Checkout Session");
    const siteUrl = getSiteUrl();
    return NextResponse.json({
      url: `${siteUrl}/trademark-search/confirmation?ref=${orderRef}&dev=1`,
      orderRef,
      dev: true,
    });
  }

  const siteUrl = getSiteUrl();
  const lineItems: Array<{
    price_data: { currency: string; product_data: { name: string; description?: string }; unit_amount: number };
    quantity: number;
  }> = [];

  if (pricing.combinedCount > 0) {
    lineItems.push({
      price_data: {
        currency: "cad",
        product_data: {
          name: "Trademark and Company Name Inquiry",
          description: "4-page trademark section plus 2-page corporate and business names, per name.",
        },
        unit_amount: Math.round(TRADEMARK_SEARCH.basePrice * 100),
      },
      quantity: pricing.combinedCount,
    });
  }
  if (pricing.deepCount > 0) {
    lineItems.push({
      price_data: {
        currency: "cad",
        product_data: {
          name: "Trademark (80 citations)",
          description: "The 80 closest registered and pending Canadian trademarks, per name.",
        },
        unit_amount: Math.round(TRADEMARK_SEARCH.deepPrice * 100),
      },
      quantity: pricing.deepCount,
    });
  }
  if (pricing.tax > 0) {
    const taxPct = pricing.taxRate === 0.14975 ? "14.975" : (pricing.taxRate * 100).toFixed(0);
    lineItems.push({
      price_data: {
        currency: "cad",
        product_data: {
          name: `Tax (${taxPct}%, ${pricing.taxRegion})`,
          description: "GST/HST as applicable to billing province",
        },
        unit_amount: Math.round(pricing.tax * 100),
      },
      quantity: 1,
    });
  }

  // Invariant: what Stripe charges must equal the total we computed, recorded
  // and showed the customer. `subtotal` sums every row, but the line items
  // above are built from the two known report types — add a third type to
  // TRADEMARK_REPORT_TYPES without adding its line item and Stripe would
  // silently undercharge. Fail the checkout loudly instead of taking the
  // wrong amount.
  const lineItemsTotalCents = lineItems.reduce(
    (sum, li) => sum + li.price_data.unit_amount * li.quantity,
    0
  );
  const expectedTotalCents = Math.round(pricing.total * 100);
  if (lineItemsTotalCents !== expectedTotalCents) {
    console.error(
      `[trademark-search-api] price mismatch for ${orderRef}: line items ${lineItemsTotalCents}c vs computed total ${expectedTotalCents}c. Checkout aborted.`
    );
    return NextResponse.json(
      { error: `We couldn't price this order correctly. Please email us at ${CONTACT_ADDRESS}.` },
      { status: 500 }
    );
  }

  // Stripe metadata is ~500 chars per value. Truncate the summary so it always
  // fits, even for 10-row orders. The full list lives in the [PENDING] intake
  // email which the operator cross-references by orderRef.
  const namesSummaryTrunc =
    namesSummary.length > 450 ? namesSummary.slice(0, 447) + "..." : namesSummary;

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: customerEmail,
      line_items: lineItems,
      success_url: `${siteUrl}/trademark-search/confirmation?session_id={CHECKOUT_SESSION_ID}&ref=${orderRef}`,
      cancel_url: `${siteUrl}/trademark-search?cancelled=1&ref=${orderRef}`,
      metadata: {
        productType: "trademark",
        service: "trademark-search",
        orderRef,
        ...attributionStripeMetadata(attribution),
        customerEmail,
        customerName,
        billingName: parsed.billingName,
        serviceLabel: TRADEMARK_SEARCH.longLabel,
        rowCount: String(parsed.rows.length),
        namesSummary: namesSummaryTrunc,
        primaryName: parsed.rows[0]?.proposedName ?? "",
        primaryReportType: parsed.rows[0]?.reportType ?? "",
      },
      payment_intent_data: {
        description: `Korporex - ${orderRef} - ${TRADEMARK_SEARCH.longLabel}`,
        metadata: { orderRef, productType: "trademark", service: "trademark-search" },
      },
    });

    if (!session.url) {
      throw new Error("Stripe returned a session without a URL");
    }
    return NextResponse.json({ url: session.url, orderRef });
  } catch (err) {
    console.error("[trademark-search-api] Stripe Checkout Session error:", err);
    return NextResponse.json(
      { error: `We couldn't start checkout. Please try again or email us at ${CONTACT_ADDRESS}.` },
      { status: 502 }
    );
  }
}

// ── Intake email ────────────────────────────────────────────────────────────

async function sendIntakeEmail(args: {
  payload: TrademarkSearchRequest;
  pricing: Pricing;
  orderRef: string;
  customerEmail: string;
  customerName: string;
  trafficSource: string;
  business?: { companyName: string };
}): Promise<void> {
  const { pricing, orderRef, customerEmail, customerName, business } = args;
  const tag = business ? "BUSINESS ACCOUNT — BILL LATER" : "PENDING";
  const subject = `[${tag}] ${orderRef} — ${TRADEMARK_SEARCH.longLabel} (${args.payload.rows.length}) — $${pricing.total.toFixed(2)} CAD`;
  const html = buildHtmlBody(args);
  await sendMail(
    {
      subject,
      html,
      to: [{ email: CONTACT_ADDRESS, name: "Korporex" }],
      replyTo: { email: customerEmail, name: customerName || customerEmail },
    },
    "trademark-search-api"
  );
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatAddress(a: { street: string; city: string; region: string; postalCode: string; country: string }) {
  return [a.street, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(", ");
}

function row(k: string, v: string) {
  return `<tr><td style="padding:6px 16px 6px 0;color:#6b7280;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;vertical-align:top;white-space:nowrap;">${escapeHtml(
    k
  )}</td><td style="padding:6px 0;color:#111827;font-size:14px;">${escapeHtml(v)}</td></tr>`;
}

function section(title: string, inner: string) {
  return `<div style="margin-top:28px;padding-top:20px;border-top:1px solid #e5e7eb;"><p style="margin:0 0 12px;color:#1B4332;font-family:Georgia,'Times New Roman',serif;font-size:16px;font-weight:700;">${escapeHtml(
    title
  )}</p>${inner}</div>`;
}

function buildHtmlBody(args: {
  payload: TrademarkSearchRequest;
  pricing: Pricing;
  orderRef: string;
  customerEmail: string;
  customerName: string;
  trafficSource: string;
  business?: { companyName: string };
}): string {
  const { payload, pricing, orderRef, trafficSource, business } = args;

  const orderRows = [
    row("Order reference", orderRef),
    row("Service", TRADEMARK_SEARCH.longLabel),
    row("Names submitted", String(payload.rows.length)),
    row("Traffic source", trafficSource),
  ].join("");

  const namesTable = payload.rows
    .map(
      (r, i) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #E5E7EB;font-size:13px;color:#6b7280;vertical-align:top;white-space:nowrap;">#${
          i + 1
        }</td><td style="padding:8px 12px;border-bottom:1px solid #E5E7EB;font-size:13px;color:#111827;"><strong>Proposed name:</strong> ${escapeHtml(
          r.proposedName
        )}${
          r.distinctiveTerm
            ? `<br><strong>Distinctive term:</strong> ${escapeHtml(r.distinctiveTerm)}`
            : `<br><strong>Distinctive term:</strong> <em>not supplied — derive it</em>`
        }<br><strong>Report type:</strong> ${escapeHtml(getReportTypeLabel(r.reportType))} ($${rowPrice(
          r.reportType
        ).toFixed(2)})</td></tr>`
    )
    .join("");
  const namesHtml = `<table style="width:100%;border-collapse:collapse;border:1px solid #E5E7EB;border-radius:6px;overflow:hidden;">${namesTable}</table>`;

  const contactRows = [
    row("Contact", `${payload.contact.contactFirstName} ${payload.contact.contactLastName}`.trim()),
    row("Contact email", payload.contact.contactEmail),
    row("Contact phone", payload.contact.contactPhone),
    ...(payload.contact.contactRole ? [row("Contact role", payload.contact.contactRole)] : []),
  ].join("");

  const billingRows = [
    row("Billing name", payload.billingName),
    row("Billing address", formatAddress(payload.billingAddress)),
  ].join("");

  const taxLabel =
    pricing.taxRate > 0
      ? `Tax (${(pricing.taxRate * 100).toFixed(pricing.taxRate === 0.14975 ? 3 : 0)}% in ${pricing.taxRegion})`
      : "Tax";
  const pricingRows = [
    ...(pricing.combinedCount > 0
      ? [
          row(
            `Trademark + Company Name Inquiry (${pricing.combinedCount} × $${TRADEMARK_SEARCH.basePrice.toFixed(2)})`,
            `$${(pricing.combinedCount * TRADEMARK_SEARCH.basePrice).toFixed(2)}`
          ),
        ]
      : []),
    ...(pricing.deepCount > 0
      ? [
          row(
            `Trademark 80 citations (${pricing.deepCount} × $${TRADEMARK_SEARCH.deepPrice.toFixed(2)})`,
            `$${(pricing.deepCount * TRADEMARK_SEARCH.deepPrice).toFixed(2)}`
          ),
        ]
      : []),
    row("Subtotal", `$${pricing.subtotal.toFixed(2)}`),
    row(taxLabel, `$${pricing.tax.toFixed(2)}`),
    row("Total (CAD)", `$${pricing.total.toFixed(2)}`),
  ].join("");

  const note = business
    ? `<p style="margin:24px 0 0;padding:12px 16px;background:#dbeafe;border-left:3px solid #1d4ed8;color:#1e3a8a;font-size:13px;line-height:1.6;"><strong>Status: BUSINESS ACCOUNT — BILL LATER.</strong> ${escapeHtml(
        business.companyName
      )} is an approved business account — no payment to wait for. Order each name's report in the Nuans portal using the report type indicated, consolidate into a single PDF and email it to the customer now. This order bills to ${escapeHtml(
        business.companyName
      )}'s monthly invoice, charged automatically to the card on file.</p>`
    : `<p style="margin:24px 0 0;padding:12px 16px;background:#fef3c7;border-left:3px solid #C5A35A;color:#78350f;font-size:13px;line-height:1.6;"><strong>Status: PENDING PAYMENT.</strong> Wait for the [PAID] email before running the searches. Once paid, order each name's report in the Nuans portal using the report type indicated, then consolidate the results into a single PDF and email it to the customer. If no "[PAID]" email arrives for <strong>${escapeHtml(
        orderRef
      )}</strong>, the customer did not finish checkout.</p>`;

  const reminder = `<p style="margin:16px 0 0;padding:12px 16px;background:#fee2e2;border-left:3px solid #dc2626;color:#7f1d1d;font-size:13px;line-height:1.6;"><strong>Deliverable is the search report only.</strong> Do not add a view on registrability, likelihood of confusion, or whether the customer should file. Those are regulated trademark agent services. Any question of that kind goes back to the customer with a referral to a trademark agent or lawyer.</p>`;

  return `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#FAFAF8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;"><div style="max-width:680px;margin:0 auto;background:#ffffff;padding:32px;border:1px solid #e5e7eb;"><div style="width:32px;height:2px;background:#C5A35A;margin-bottom:20px;"></div><h1 style="margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:700;color:#1B4332;">New trademark search order — ${escapeHtml(
    orderRef
  )}</h1><p style="margin:0 0 24px;color:#6b7280;font-size:13px;">Submitted from /trademark-search</p>${section(
    "Order",
    `<table style="width:100%;border-collapse:collapse;">${orderRows}</table>`
  )}${section(
    `Names to search (${payload.rows.length})`,
    namesHtml
  )}${section(
    "Contact",
    `<table style="width:100%;border-collapse:collapse;">${contactRows}</table>`
  )}${section(
    "Pricing",
    `<table style="width:100%;border-collapse:collapse;">${pricingRows}</table>`
  )}${section(
    "Billing",
    `<table style="width:100%;border-collapse:collapse;">${billingRows}</table>`
  )}${note}${reminder}</div></body></html>`;
}
