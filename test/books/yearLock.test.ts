import assert from "node:assert/strict";
import { test } from "node:test";
import type { NewExpense } from "../../src/lib/books/entries";
import { quarterOf } from "../../src/lib/books/hst";
import { addExpense, closeYear, closedYears, hstReport, listExpenses, markFiled, reopenYear, replaceExpense, voidEntry } from "../../src/lib/books/store";
import { openTestBooks } from "./testBooks";

const expense = (date: string): NewExpense => ({
  date,
  vendor: "Staples",
  category: "6030",
  totalCents: 11300,
  taxCents: 1300,
  paidFrom: "1010",
  note: "",
  receiptId: null,
});

test("a year cannot be closed before it is over", async () => {
  const books = await openTestBooks();
  await assert.rejects(closeYear(books.rpc, 2027, "2027-12-31"), /not over yet/);
  assert.deepEqual(await closedYears(books.rpc), []);
  await closeYear(books.rpc, 2027, "2028-01-01");
  await closeYear(books.rpc, 2027, "2028-01-02");
  assert.deepEqual(await closedYears(books.rpc), [2027]);
});

test("nothing dated in a closed year can be added, corrected, cancelled or filed; other years are untouched", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, expense("2027-06-10"));
  await addExpense(books.rpc, expense("2027-11-01"));
  for (const quarter of [1, 2, 3] as const) await markFiled(books.rpc, quarterOf(2027, quarter), "2028-01-05");
  await closeYear(books.rpc, 2027, "2028-01-05");

  const closed = /The year 2027 is closed/;
  await assert.rejects(addExpense(books.rpc, expense("2027-12-31")), closed);
  await assert.rejects(voidEntry(books.rpc, id, "mistake"), closed);
  await assert.rejects(replaceExpense(books.rpc, id, { ...expense("2027-06-10"), totalCents: 22600 }), closed);
  // Filing the last quarter would post its settlement into the closed year.
  await assert.rejects(markFiled(books.rpc, quarterOf(2027, 4), "2028-02-01"), closed);
  // The refused changes left nothing behind.
  assert.equal((await listExpenses(books.rpc, 2027)).length, 2);
  assert.equal((await hstReport(books.rpc, quarterOf(2027, 4), "2028-02-01")).filedOn, null);

  await addExpense(books.rpc, expense("2028-01-03"));
  assert.equal((await listExpenses(books.rpc, 2028)).length, 1);
});

test("a reopened year takes changes again", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, expense("2027-06-10"));
  await closeYear(books.rpc, 2027, "2028-01-05");
  await reopenYear(books.rpc, 2027);
  assert.deepEqual(await closedYears(books.rpc), []);
  await voidEntry(books.rpc, id, "accountant's adjustment");
  assert.equal((await listExpenses(books.rpc, 2027)).filter((row) => !row.voided).length, 0);
});
