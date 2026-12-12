import assert from "node:assert/strict";
import { test } from "node:test";
import { quarterContaining, quarterOf, type HstReport, type QuarterNumber } from "../../src/lib/books/hst";
import { addExpense, addSale, addTransfer, hstReport, markFiled, voidEntry, type BooksRpc } from "../../src/lib/books/store";
import { openTestBooks } from "./testBooks";

const Q1 = quarterOf(2027, 1);
const Q2 = quarterOf(2027, 2);
const Q3 = quarterOf(2027, 3);

function sale(rpc: BooksRpc, date: string, subtotalCents: number, taxCents: number): Promise<number> {
  return addSale(rpc, { date, customer: "Client", province: "ON", subtotalCents, taxCents, depositTo: "1050", note: "" });
}

function expense(rpc: BooksRpc, date: string, totalCents: number, taxCents: number): Promise<number> {
  return addExpense(rpc, {
    date,
    vendor: "Vendor",
    category: "6020",
    totalCents,
    taxCents,
    paidFrom: "1010",
    note: "",
    receiptId: null,
  });
}

function line(report: HstReport, number: string): number {
  const found = report.lines.find((candidate) => candidate.line === number);
  assert.ok(found, `line ${number} missing`);
  return found.cents;
}

test("quarters follow the calendar year and are due one month after they end", () => {
  assert.deepEqual(
    [1, 2, 3, 4].map((q) => quarterOf(2027, q as QuarterNumber)).map((q) => [q.start, q.end, q.due]),
    [
      ["2027-01-01", "2027-03-31", "2027-04-30"],
      ["2027-04-01", "2027-06-30", "2027-07-31"],
      ["2027-07-01", "2027-09-30", "2027-10-31"],
      ["2027-10-01", "2027-12-31", "2028-01-31"],
    ],
  );
  assert.equal(quarterContaining("2026-12-12").label, "Q4 2026");
  assert.equal(quarterContaining("2027-04-01").label, "Q2 2027");
});

test("the return lines add up from sales and expenses in the quarter", async () => {
  const { rpc } = await openTestBooks();
  await sale(rpc, "2027-01-15", 49950, 6494);
  await sale(rpc, "2027-03-31", 20000, 2600);
  await expense(rpc, "2027-02-01", 22600, 2600);
  await sale(rpc, "2027-04-01", 99900, 12987);

  const report = await hstReport(rpc, Q1, "2027-04-10");
  assert.equal(line(report, "101"), 70000, "69,950.00 rounds to whole dollars");
  assert.equal(line(report, "103"), 9094);
  assert.equal(line(report, "105"), 9094);
  assert.equal(line(report, "106"), 2600);
  assert.equal(line(report, "108"), 2600);
  assert.equal(line(report, "109"), 6494);
  assert.equal(line(report, "115"), 6494, "net tax above zero is the amount owing");
  assert.equal(line(report, "114"), 0);
  assert.deepEqual(
    report.lines.map((reported) => reported.line),
    ["101", "135", "136", "103", "104", "105", "106", "107", "108", "109", "110", "111", "205", "405", "114", "115"],
    "same order as the CRA filing screen",
  );
  assert.equal(report.blocker, null);
});

test("an empty quarter reports plain zeros", async () => {
  const { rpc } = await openTestBooks();
  const report = await hstReport(rpc, Q1, "2027-04-10");
  for (const reported of report.lines) assert.ok(Object.is(reported.cents, 0), `line ${reported.line}`);
});

test("a quarter cannot be filed before it ends, twice, or out of order", async () => {
  const { rpc } = await openTestBooks();
  await sale(rpc, "2027-01-15", 10000, 1300);
  assert.equal((await hstReport(rpc, Q1, "2027-03-31")).blocker, "Q1 2027 has not ended yet");
  await assert.rejects(markFiled(rpc, Q1, "2027-03-31"), /has not ended/);
  await assert.rejects(markFiled(rpc, Q2, "2027-07-05"), /Mark Q1 2027 as filed first/);
  await markFiled(rpc, Q1, "2027-04-10");
  await assert.rejects(markFiled(rpc, Q1, "2027-04-11"), /already marked as filed/);
  await markFiled(rpc, Q2, "2027-07-05");
});

test("filing freezes the figures and moves the balance to 'owing to CRA'", async () => {
  const books = await openTestBooks();
  await sale(books.rpc, "2027-01-15", 10000, 1300);
  await expense(books.rpc, "2027-02-01", 5650, 650);
  await markFiled(books.rpc, Q1, "2027-04-10");

  const filed = await hstReport(books.rpc, Q1, "2027-06-01");
  assert.equal(filed.filedOn, "2027-04-10");
  assert.equal(line(filed, "109"), 650);

  const balances = await books.sql<{ account: string; total: number }>(
    "select account, sum(amount_cents)::int as total from books_postings group by account",
  );
  const balance = (account: string) => balances.find((row) => row.account === account)?.total ?? 0;
  assert.equal(balance("2310"), 0, "collected tax is cleared");
  assert.equal(balance("1210"), 0, "ITCs are cleared");
  assert.equal(balance("2300"), -650, "net tax is owed to CRA");

  await assert.rejects(
    books.sql("update books_hst_filings set itc_cents = 0"),
    /cannot be edited or deleted/,
    "a filed return cannot be altered",
  );
});

test("a receipt found after filing is claimed on the next return, never twice", async () => {
  const { rpc } = await openTestBooks();
  await sale(rpc, "2027-01-15", 10000, 1300);
  await markFiled(rpc, Q1, "2027-04-10");

  await expense(rpc, "2027-03-20", 11300, 1300);
  assert.equal(line(await hstReport(rpc, Q1, "2027-05-01"), "106"), 0, "the filed quarter does not change");

  const next = await hstReport(rpc, Q2, "2027-07-05");
  assert.equal(line(next, "106"), 1300);
  assert.equal(next.lateEntryCount, 1);

  await markFiled(rpc, Q2, "2027-07-05");
  assert.equal(line(await hstReport(rpc, Q3, "2027-10-05"), "106"), 0);
});

test("cancelling a sale that was already filed takes it back on the next return", async () => {
  const { rpc } = await openTestBooks();
  const filedSale = await sale(rpc, "2027-01-15", 10000, 1300);
  await markFiled(rpc, Q1, "2027-04-10");
  await voidEntry(rpc, filedSale, "Refunded in full");

  assert.equal(line(await hstReport(rpc, Q1, "2027-05-01"), "103"), 1300, "the filed quarter does not change");
  const next = await hstReport(rpc, Q2, "2027-07-05");
  assert.equal(line(next, "101"), -10000);
  assert.equal(line(next, "103"), -1300);
  assert.equal(line(next, "109"), -1300);
  assert.equal(line(next, "114"), 1300, "net tax below zero is the refund claimed");
  assert.equal(line(next, "115"), 0);
});

test("cancelling before filing leaves nothing on the return", async () => {
  const { rpc } = await openTestBooks();
  const mistake = await sale(rpc, "2027-01-15", 10000, 1300);
  await voidEntry(rpc, mistake, "Typed twice");
  const report = await hstReport(rpc, Q1, "2027-04-10");
  assert.equal(line(report, "101"), 0);
  assert.equal(line(report, "103"), 0);
});

test("paying CRA clears what the filed return said was owing, without touching the next return", async () => {
  const books = await openTestBooks();
  await sale(books.rpc, "2027-01-15", 10000, 1300);
  await markFiled(books.rpc, Q1, "2027-04-10");
  await addTransfer(books.rpc, { date: "2027-04-20", moveId: "hst-payment", amountCents: 1300, note: "" });

  const [owing] = await books.sql<{ total: number }>(
    "select sum(amount_cents)::int as total from books_postings where account = '2300'",
  );
  assert.equal(owing?.total, 0);
  const next = await hstReport(books.rpc, Q2, "2027-07-05");
  assert.equal(line(next, "103"), 0);
  assert.equal(line(next, "106"), 0);
});
