import assert from "node:assert/strict";
import { test } from "node:test";
import { quarterOf } from "../../src/lib/books/hst";
import { currentOpening, impliedRetainedEarnings, openingAccounts, setOpening } from "../../src/lib/books/opening";
import { accountBalances, addExpense, hstReport, loadChart, markFiled } from "../../src/lib/books/store";
import { openTestBooks } from "./testBooks";

// Chequing 5,000.00 owned; credit card 24.79 and GST/HST 300.00 owed; 100.00 of shares.
const balances = { "1010": 500000, "2100": 2479, "2300": 30000, "3000": 10000 };
const opening = { date: "2026-12-31", balances };
const retained = 500000 - 2479 - 30000 - 10000;

test("starting balances carry into the first year and retained earnings makes them agree", async () => {
  const books = await openTestBooks();
  const chart = await loadChart(books.rpc);
  assert.equal(impliedRetainedEarnings(chart, opening), retained);

  assert.equal(await currentOpening(books.rpc), null);
  await setOpening(books.rpc, opening);
  assert.deepEqual(await currentOpening(books.rpc), { ...opening, retainedEarningsCents: retained });

  const year = await accountBalances(books.rpc, 2027);
  const start = Object.fromEntries(year.map((balance) => [balance.account.code, balance.openingCents]));
  assert.deepEqual(start, { "1010": 500000, "2100": -2479, "2300": -30000, "3000": -10000, "3600": -retained });
});

test("saving starting balances again replaces the earlier ones", async () => {
  const books = await openTestBooks();
  await setOpening(books.rpc, opening);
  await setOpening(books.rpc, { date: "2026-12-31", balances: { "1010": 123400 } });

  assert.deepEqual(await currentOpening(books.rpc), {
    date: "2026-12-31",
    balances: { "1010": 123400 },
    retainedEarningsCents: 123400,
  });
  const year = await accountBalances(books.rpc, 2027);
  assert.deepEqual(
    Object.fromEntries(year.map((balance) => [balance.account.code, balance.openingCents])),
    { "1010": 123400, "3600": -123400 },
  );
});

test("starting balances stay out of the GST/HST return and do not hold up filing", async () => {
  const books = await openTestBooks();
  await setOpening(books.rpc, opening);
  await addExpense(books.rpc, {
    date: "2027-02-10",
    vendor: "Staples",
    category: "6030",
    totalCents: 11300,
    taxCents: 1300,
    paidFrom: "1010",
    note: "",
    receiptId: null,
  });

  const quarter = quarterOf(2027, 1);
  const report = await hstReport(books.rpc, quarter, "2027-04-10");
  const line = (number: string) => report.lines.find((candidate) => candidate.line === number)?.cents;
  assert.equal(line("106"), 1300);
  assert.equal(line("101"), 0);
  assert.equal(line("105"), 0);
  assert.equal(report.lateEntryCount, 0);
  // The quarter holding the starting balances (Q4 2026) has nothing to file first.
  assert.equal(report.blocker, null);
  await markFiled(books.rpc, quarter, "2027-04-10");
});

test("starting balances are refused when they would land on or after entries already made", async () => {
  const books = await openTestBooks();
  await addExpense(books.rpc, {
    date: "2026-11-05",
    vendor: "Test",
    category: "6030",
    totalCents: 1000,
    taxCents: 0,
    paidFrom: "1010",
    note: "",
    receiptId: null,
  });
  await assert.rejects(setOpening(books.rpc, opening), /before the first entry/);
});

test("only balance-sheet accounts can be given a starting balance", async () => {
  const books = await openTestBooks();
  const codes = openingAccounts(await loadChart(books.rpc)).map((account) => account.code);
  for (const worked of ["3600", "1210", "2310", "4000", "6030"]) assert.ok(!codes.includes(worked), worked);
  await assert.rejects(setOpening(books.rpc, { date: "2026-12-31", balances: { "4000": 100 } }), /cannot be given/);
  await assert.rejects(setOpening(books.rpc, { date: "2026-12-31", balances: {} }), /at least one/);
});

test("the backup holds every kind of record, cancelled ones included", async () => {
  const books = await openTestBooks();
  await setOpening(books.rpc, opening);
  await setOpening(books.rpc, opening);
  const backup = await books.rpc<Record<string, unknown[]>>("books_backup", {});
  assert.deepEqual(Object.keys(backup).sort(), [
    "categories",
    "closedYears",
    "entries",
    "hstFilings",
    "importedLines",
    "postings",
    "receipts",
    "vendorRules",
  ]);
  // Two opening entries plus the one cancelling the first.
  assert.equal(backup.entries?.length, 3);
});
