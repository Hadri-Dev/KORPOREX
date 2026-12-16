import assert from "node:assert/strict";
import { test } from "node:test";
import type Stripe from "stripe";
import { getDocumentProxy } from "unpdf";
import { InvoiceError, defaultBillTo, invoiceFromOrder } from "../../src/lib/invoice";
import { buildInvoicePdf } from "../../src/lib/invoicePdf";

// Made-up orders in the shape Stripe returns them.
function order(lines: [string, number][], overrides: Partial<Stripe.Checkout.Session> = {}) {
  const session = {
    id: "cs_test_a1b2c3d4e5f6g7h8",
    created: Date.parse("2027-01-15T18:00:00Z") / 1000,
    currency: "cad",
    payment_status: "paid",
    amount_total: lines.reduce((total, [, cents]) => total + cents, 0),
    metadata: { orderRef: "KPX-20270115-TEST", billingName: "Sample Customer Inc." },
    customer_details: {
      email: "customer@example.com",
      name: "Pat Sample",
      address: { line1: "100 Example Street", line2: null, city: "Toronto", state: "ON", postal_code: "M5H 1A1", country: "CA" },
    },
    ...overrides,
  } as unknown as Stripe.Checkout.Session;
  const items = lines.map(([description, amount_total]) => ({ description, quantity: 1, amount_total })) as unknown as Stripe.LineItem[];
  return { session, items };
}

test("an Ontario order becomes an invoice with the tax as its own row", () => {
  const { session, items } = order([
    ["Ontario Incorporation", 59900],
    ["Tax (13%, ON)", 7787],
  ]);
  const invoice = invoiceFromOrder(session, items, defaultBillTo(session));
  assert.equal(invoice.number, "KPX-20270115-TEST");
  assert.equal(invoice.date, "2027-01-15");
  assert.deepEqual(invoice.billTo, {
    name: "Sample Customer Inc.",
    addressLines: ["100 Example Street", "Toronto, ON, M5H 1A1", "Canada"],
    email: "customer@example.com",
  });
  assert.deepEqual(invoice.lines, [{ description: "Ontario Incorporation", quantity: 1, amountCents: 59900 }]);
  assert.equal(invoice.subtotalCents, 59900);
  assert.deepEqual(invoice.taxes, [{ label: "HST 13% (ON)", amountCents: 7787 }]);
  assert.equal(invoice.totalCents, 67687);
});

test("tax rows are named for what was charged", () => {
  const label = (line: string) => {
    const { session, items } = order([["Service", 10000], [line, 500]]);
    return invoiceFromOrder(session, items, { name: "A", address: "" }).taxes[0]?.label;
  };
  assert.equal(label("Tax (5%, AB)"), "GST 5% (AB)");
  assert.equal(label("Tax (5%, QC)"), "GST 5% (QC)");
  assert.equal(label("Tax (14.975%, QC)"), "GST 5% + QST 9.975% (QC)");
  assert.equal(label("Tax (13%, ON, billed outside Canada)"), "HST 13% (ON)");
  assert.equal(label("HST (13%)"), "HST 13%");
});

test("an order with no tax, and the owner's own name and address, are used as given", () => {
  const { session, items } = order([["NUANS Name Search Report", 3999]]);
  const invoice = invoiceFromOrder(session, items, { name: " Other Company Ltd. ", address: "1 Road\n\n City, QC " });
  assert.deepEqual(invoice.taxes, []);
  assert.equal(invoice.billTo.name, "Other Company Ltd.");
  assert.deepEqual(invoice.billTo.addressLines, ["1 Road", "City, QC"]);
});

test("no invoice for an unpaid order, a nameless one, or lines that do not add up", () => {
  const unpaid = order([["Service", 10000]], { payment_status: "unpaid" });
  assert.throws(() => invoiceFromOrder(unpaid.session, unpaid.items, { name: "A", address: "" }), InvoiceError);
  const paid = order([["Service", 10000]]);
  assert.throws(() => invoiceFromOrder(paid.session, paid.items, { name: "  ", address: "" }), /made out to/);
  const short = order([["Service", 10000]], { amount_total: 11300 });
  assert.throws(() => invoiceFromOrder(short.session, short.items, { name: "A", address: "" }), /do not add up/);
});

test("the PDF carries the seller's GST/HST number, the buyer and the total, and survives letters the font lacks", async () => {
  const { session, items } = order([
    ["Ontario Incorporation — Standard package", 59900],
    ["Tax (13%, ON)", 7787],
  ]);
  const invoice = invoiceFromOrder(session, items, { name: "Société Éxemple Ltée / Сергей", address: "100 Example Street" });
  const pdf = await getDocumentProxy(await buildInvoicePdf(invoice));
  assert.equal(pdf.numPages, 1);
  const content = await (await pdf.getPage(1)).getTextContent();
  const words = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
  for (const expected of ["INVOICE", "KPX-20270115-TEST", "Korporex Business Solutions Inc.", "GST/HST No. 743904765 RT0001", "Société Éxemple Ltée", "HST 13% (ON)", "$676.87", "Balance due"]) {
    assert.ok(words.includes(expected), expected);
  }
});
