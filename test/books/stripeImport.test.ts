import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { buildStripeWorkbook } from "../../src/lib/books/stripeReport";
import { test } from "node:test";
import { quarterOf } from "../../src/lib/books/hst";
import {
  monthPieces,
  stripeTotals,
  type StripePreviewItem,
  importStripe,
  previewStripe,
  safeToAutoImport,
  splitCharge,
  stripeItems,
  stripeSpan,
  torontoDay,
  type StripeActivity,
  type StripeChargeFacts,
} from "../../src/lib/books/stripeImport";
import { accountBalanceOn, hstReport, listSales, listTransfers } from "../../src/lib/books/store";
import { openTestBooks, type TestBooks } from "./testBooks";

// 2027-02-10 15:00 UTC = 10:00 in Toronto.
const FEB_10 = Date.UTC(2027, 1, 10, 15) / 1000;

function charge(change: Partial<StripeChargeFacts> = {}): StripeChargeFacts {
  return {
    id: "ch_ontario",
    created: FEB_10,
    amountCents: 11300,
    feeCents: 358,
    feeTaxCents: 0,
    customer: "Example Client Inc.",
    label: "KPX-1001 NUANS report",
    lines: [
      { name: "NUANS report (first name)", amountCents: 10000 },
      { name: "Tax (13%, ON)", amountCents: 1300 },
    ],
    ...change,
  };
}

const quebec = charge({
  id: "ch_quebec",
  amountCents: 114975,
  feeCents: 3364,
  feeTaxCents: 387,
  lines: [
    { name: "Standard incorporation - Federal (Canada)", amountCents: 100000 },
    { name: "Tax (14.975%, QC)", amountCents: 14975 },
  ],
});

async function postingsOf(books: TestBooks, reference: string): Promise<Record<string, number>> {
  const rows = await books.sql<{ account: string; amount_cents: number }>(
    `select p.account, p.amount_cents::int as amount_cents from books_postings p
     join books_card_lines c on c.entry_id = p.entry_id where c.reference = '${reference}'`,
  );
  return Object.fromEntries(rows.map((row) => [row.account, row.amount_cents]));
}

test("the tax is read back from the checkout's tax line", () => {
  assert.deepEqual(splitCharge(charge()), { province: "ON", subtotalCents: 10000, gstHstCents: 1300, qstCents: 0, certain: true });
  assert.deepEqual(splitCharge(quebec), { province: "QC", subtotalCents: 100000, gstHstCents: 5000, qstCents: 9975, certain: true });

  const consult = charge({ amountCents: 16950, lines: [{ name: "Legal consultation - 30 minutes", amountCents: 15000 }, { name: "HST (13%)", amountCents: 1950 }] });
  assert.deepEqual(splitCharge(consult), { province: "ON", subtotalCents: 15000, gstHstCents: 1950, qstCents: 0, certain: true });

  const renewalAbroad = charge({ lines: [{ name: "Registered office (12 months)", amountCents: 10000 }, { name: "Tax (13%, ON, billed outside Canada)", amountCents: 1300 }] });
  assert.equal(splitCharge(renewalAbroad).province, "ON");
  assert.equal(splitCharge(renewalAbroad).certain, true);

  const untaxed = charge({ amountCents: 1999, lines: [{ name: "Corporation Profile Report", amountCents: 1999 }] });
  assert.deepEqual(splitCharge(untaxed), { province: "", subtotalCents: 1999, gstHstCents: 0, qstCents: 0, certain: true });
});

test("a payment whose tax cannot be read is marked for the owner, never guessed silently", () => {
  const assumed = { province: "ON", subtotalCents: 10000, gstHstCents: 1300, qstCents: 0, certain: false };
  assert.deepEqual(splitCharge(charge({ lines: null })), assumed, "not from a website checkout");
  assert.deepEqual(splitCharge(charge({ lines: [{ name: "Something", amountCents: 500 }] })), assumed, "lines do not add up");
  assert.deepEqual(
    splitCharge(charge({ lines: [{ name: "A", amountCents: 9000 }, { name: "Tax (13%, ON)", amountCents: 1300 }, { name: "Tax (5%, AB)", amountCents: 1000 }] })),
    assumed,
    "two tax lines",
  );
  assert.equal(splitCharge(charge({ lines: [{ name: "A", amountCents: 10000 }, { name: "Tax (13%, ZZ)", amountCents: 1300 }] })).certain, false);
});

test("the Toronto day decides the date, and the span read from Stripe covers it", () => {
  assert.equal(torontoDay(Date.UTC(2027, 0, 1, 3) / 1000), "2026-12-31", "3 a.m. UTC is still the evening before in Toronto");
  const { fromUnix, toUnix } = stripeSpan("2027-01-01", "2027-01-31");
  const lastMinute = Date.UTC(2027, 1, 1, 4, 59) / 1000;
  assert.equal(torontoDay(lastMinute), "2027-01-31");
  assert.ok(fromUnix <= Date.UTC(2027, 0, 1, 5) / 1000 && lastMinute < toUnix);
});

const activity: StripeActivity = {
  charges: [charge(), quebec],
  refunds: [{ id: "re_half", created: FEB_10 + 86_400, amountCents: 5650, charge: charge() }],
  payouts: [{ id: "po_one", arrivalDate: Date.UTC(2027, 1, 12) / 1000, amountCents: 100000 }],
};

test("payments, refunds and payouts become balanced entries", async () => {
  const books = await openTestBooks();
  assert.equal(await importStripe(books.rpc, activity, () => true), 4);

  assert.deepEqual(await postingsOf(books, "stripe:ch_ontario"), { "1050": 10942, "6070": 358, "4000": -10000, "2310": -1300 });
  assert.deepEqual(await postingsOf(books, "stripe:ch_quebec"), {
    "1050": 111611,
    "6070": 2977,
    "1210": 387,
    "4000": -100000,
    "2310": -5000,
    "2320": -9975,
  });
  assert.deepEqual(await postingsOf(books, "stripe:re_half"), { "1050": -5650, "4000": 5000, "2310": 650 });
  assert.deepEqual(await postingsOf(books, "stripe:po_one"), { "1010": 100000, "1050": -100000 });

  // What Stripe is still holding: both payments net of fees, less the refund and the payout.
  assert.equal(await accountBalanceOn(books.rpc, "1050", "2027-02-28"), 10942 + 111611 - 5650 - 100000);
  assert.equal(await accountBalanceOn(books.rpc, "1050", "2027-02-10"), 10942 + 111611);

  const sales = await listSales(books.rpc, 2027);
  assert.deepEqual(
    sales.map((sale) => [sale.date, sale.customer, sale.province, sale.subtotalCents, sale.taxCents, sale.depositToName]),
    [
      ["2027-02-11", "Example Client Inc.", "ON", -5000, -650, "Stripe balance"],
      ["2027-02-10", "Example Client Inc.", "QC", 100000, 5000, "Stripe balance"],
      ["2027-02-10", "Example Client Inc.", "ON", 10000, 1300, "Stripe balance"],
    ],
  );
  assert.equal((await listTransfers(books.rpc, 2027))[0]?.amountCents, 100000);
});

test("the GST/HST return counts Quebec's GST but not its QST, and claims the tax on Stripe's fee", async () => {
  const books = await openTestBooks();
  await importStripe(books.rpc, activity, () => true);
  const report = await hstReport(books.rpc, quarterOf(2027, 1), "2027-04-10");
  const line = (number: string) => report.lines.find((candidate) => candidate.line === number)?.cents;
  assert.equal(line("101"), 105000, "100.00 + 1,000.00 less the 50.00 refunded");
  assert.equal(line("103"), 1300 + 5000 - 650);
  assert.equal(line("106"), 387);
});

test("reading the same days again adds nothing", async () => {
  const books = await openTestBooks();
  await importStripe(books.rpc, activity, () => true);
  assert.equal(await importStripe(books.rpc, activity, () => true), 0);
  assert.ok((await previewStripe(books.rpc, activity)).every((entry) => entry.inBooks));
  assert.equal((await listSales(books.rpc, 2027)).length, 3);
});

test("the owner's province and tax are used only where Stripe had no record", async () => {
  const books = await openTestBooks();
  const unknown: StripeActivity = { charges: [charge({ id: "ch_invoice", lines: null }), charge()], refunds: [], payouts: [] };
  const overrides = {
    "stripe:ch_invoice": { province: "AB", taxCents: 538 },
    "stripe:ch_ontario": { province: "AB", taxCents: 538 },
  };
  await importStripe(books.rpc, unknown, () => true, overrides);
  assert.deepEqual(await postingsOf(books, "stripe:ch_invoice"), { "1050": 10942, "6070": 358, "4000": -10762, "2310": -538 });
  assert.deepEqual(await postingsOf(books, "stripe:ch_ontario"), { "1050": 10942, "6070": 358, "4000": -10000, "2310": -1300 });
  await assert.rejects(
    importStripe(books.rpc, { charges: [charge({ id: "ch_bad", lines: null })], refunds: [], payouts: [] }, () => true, {
      "stripe:ch_bad": { province: "Mars", taxCents: 0 },
    }),
    /province/,
  );
});

test("the daily run only takes what needs no judgment, from the books' start date", () => {
  const before2027 = Date.UTC(2026, 11, 20, 15) / 1000;
  const items = stripeItems({
    charges: [charge(), charge({ id: "ch_unknown", lines: null }), charge({ id: "ch_early", created: before2027 })],
    refunds: [],
    payouts: [
      { id: "po_good", arrivalDate: Date.UTC(2027, 1, 12) / 1000, amountCents: 5000 },
      { id: "po_negative", arrivalDate: Date.UTC(2027, 1, 12) / 1000, amountCents: -5000 },
    ],
  });
  assert.deepEqual(
    items.filter(safeToAutoImport).map((item) => item.reference),
    ["stripe:ch_ontario", "stripe:po_good"],
  );
});

test("a long period is cut into calendar months with no day missed or repeated", () => {
  assert.deepEqual(monthPieces({ from: "2026-12-10", to: "2026-12-13" }), [{ from: "2026-12-10", to: "2026-12-13" }]);
  assert.deepEqual(monthPieces({ from: "2026-11-15", to: "2027-01-02" }), [
    { from: "2026-11-15", to: "2026-11-30" },
    { from: "2026-12-01", to: "2026-12-31" },
    { from: "2027-01-01", to: "2027-01-02" },
  ]);
  const year = monthPieces({ from: "2028-01-01", to: "2028-12-31" });
  assert.equal(year.length, 12);
  assert.deepEqual(year[1], { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(monthPieces({ from: "2027-02-01", to: "2027-01-01" }), []);
});

test("the period totals and the Excel file agree with the list", async () => {
  const payment = (type: "sale" | "refund", reference: string, totalCents: number, gstHstCents: number, feeCents: number) => ({
    inBooks: type === "refund",
    item: {
      type,
      reference,
      date: "2026-03-05",
      customer: "Test Customer Inc.",
      label: "KPX-1 Incorporation",
      province: "ON",
      totalCents,
      subtotalCents: totalCents - gstHstCents,
      gstHstCents,
      qstCents: 0,
      feeCents,
      feeTaxCents: 0,
      certain: true,
    },
  });
  const items: StripePreviewItem[] = [
    payment("sale", "stripe:ch_1", 22600, 2600, 686),
    payment("sale", "stripe:ch_2", 11300, 1300, 358),
    payment("refund", "stripe:re_1", 11300, 1300, 0),
    { inBooks: false, item: { type: "payout", reference: "stripe:po_1", date: "2026-03-09", amountCents: 20000 } },
  ];

  assert.deepEqual(stripeTotals(items), {
    saleCount: 2,
    paidCents: 33900,
    refundCount: 1,
    refundedCents: 11300,
    netBeforeTaxCents: 20000,
    gstHstCents: 2600,
    qstCents: 0,
    feeCents: 1044,
    payoutCount: 1,
    paidOutCents: 20000,
  });

  const workbook = new ExcelJS.Workbook();
  const file = await buildStripeWorkbook({ from: "2026-01-01", to: "2026-12-31" }, items);
  await workbook.xlsx.load(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  const sales = workbook.getWorksheet("Sales and refunds");
  const rows = (sales?.getSheetValues() ?? []).filter(Boolean) as unknown[][];
  assert.equal(rows.filter((row) => row[2] === "Sale").length, 2);
  assert.deepEqual(rows.find((row) => row[2] === "Refund")?.slice(6, 12), [-100, -13, 0, -113, 0, "Yes"]);
  assert.deepEqual(rows.find((row) => row[1] === "Total")?.slice(6, 11), [200, 26, 0, 226, 10.44]);
  const payouts = (workbook.getWorksheet("Payouts")?.getSheetValues() ?? []).filter(Boolean) as unknown[][];
  assert.deepEqual(payouts.find((row) => row[1] === "Total")?.[2], 200);
});
