import assert from "node:assert/strict";
import { test } from "node:test";
import type { NewExpense } from "../../src/lib/books/entries";
import { InputError } from "../../src/lib/books/errors";
import { quarterOf } from "../../src/lib/books/hst";
import {
  accountBalances,
  addExpense,
  addReceipt,
  hstReport,
  listExpenses,
  loadChart,
  markFiled,
  replaceExpense,
  saveCategory,
} from "../../src/lib/books/store";
import { openTestBooks } from "./testBooks";

const paperFields = {
  date: "2027-02-10",
  vendor: "Staples",
  category: "6030",
  totalCents: 11300,
  taxCents: 1300,
  paidFrom: "1010",
  note: "Printer paper",
};
const paper: NewExpense = { ...paperFields, receiptId: null };

test("editing an expense keeps the original in the records and shows the corrected one", async () => {
  const books = await openTestBooks();
  const receipt = await addReceipt(books.rpc, { name: "staples.pdf", storedPath: "ab/abc.pdf", sha256: "a".repeat(64) });
  const id = await addExpense(books.rpc, { ...paper, receiptId: receipt.id });

  const changes = { ...paperFields, vendor: "Staples Canada", category: "6020", totalCents: 22600, taxCents: 2600 };
  const correctedId = await replaceExpense(books.rpc, id, changes);

  const all = await listExpenses(books.rpc, 2027);
  assert.equal(all.length, 2);
  const [corrected] = all.filter((expense) => !expense.voided);
  assert.equal(corrected?.id, correctedId);
  assert.equal(corrected?.vendor, "Staples Canada");
  assert.equal(corrected?.categoryCode, "6020");
  assert.equal(corrected?.totalCents, 22600);
  assert.equal(corrected?.taxCents, 2600);
  assert.equal(corrected?.paidFromCode, "1010");
  assert.equal(corrected?.receipt?.id, receipt.id);

  // Only the corrected figures are left in the ledger.
  const balances = await accountBalances(books.rpc, 2027);
  const closing = Object.fromEntries(balances.map((balance) => [balance.account.code, balance.closingCents]));
  assert.deepEqual(closing, { "1010": -22600, "1210": 2600, "6020": 20000 });

  await assert.rejects(replaceExpense(books.rpc, id, changes), /already cancelled/);
  await assert.rejects(replaceExpense(books.rpc, 9999, changes), InputError);
});

test("the tax shown for editing splits back to the same claim, even for meals", async () => {
  const books = await openTestBooks();
  await addExpense(books.rpc, { ...paper, category: "6010", totalCents: 5001, taxCents: 575 });
  const [meal] = await listExpenses(books.rpc, 2027);
  assert.equal(meal?.itcCents, 288);
  const { id, ...rest } = meal!;
  await replaceExpense(books.rpc, id, {
    date: rest.date,
    vendor: "Renamed only",
    category: rest.categoryCode,
    totalCents: rest.totalCents,
    taxCents: rest.taxCents,
    paidFrom: rest.paidFromCode,
    note: rest.note,
  });
  const [after] = (await listExpenses(books.rpc, 2027)).filter((expense) => !expense.voided);
  assert.equal(after?.itcCents, 288);
});

test("correcting an expense that was already filed changes the next return, not the filed one", async () => {
  const books = await openTestBooks();
  const id = await addExpense(books.rpc, paper);
  const q1 = quarterOf(2027, 1);
  await markFiled(books.rpc, q1, "2027-04-10");

  const changes = { ...paperFields, totalCents: 5650, taxCents: 650 };
  await replaceExpense(books.rpc, id, changes);

  const line = (report: Awaited<ReturnType<typeof hstReport>>, number: string) =>
    report.lines.find((candidate) => candidate.line === number)?.cents;
  assert.equal(line(await hstReport(books.rpc, q1, "2027-07-10"), "106"), 1300);
  assert.equal(line(await hstReport(books.rpc, quarterOf(2027, 2), "2027-07-10"), "106"), -650);
});

test("the owner can rename a category and add one modelled on an existing one", async () => {
  const books = await openTestBooks();
  await saveCategory(books.rpc, { code: "6030", name: "Office and printing", basedOn: null });
  const code = await saveCategory(books.rpc, { code: null, name: "Courier", basedOn: "6030" });
  assert.equal(code, "6200");
  assert.equal(await saveCategory(books.rpc, { code: null, name: "Client gifts", basedOn: "6010" }), "6210");
  await saveCategory(books.rpc, { code, name: "Courier and postage", basedOn: null });

  const chart = await loadChart(books.rpc);
  assert.equal(chart.require("6030").name, "Office and printing");
  assert.deepEqual(chart.require("6200"), {
    code: "6200",
    name: "Courier and postage",
    type: "expense",
    gifi: "8811",
    expense: { itcPercent: 100, usuallyHasHst: true },
    basedOn: "6030",
  });

  // A category modelled on meals claims half the tax, like meals.
  await addExpense(books.rpc, { ...paper, category: "6210" });
  await addExpense(books.rpc, { ...paper, category: "6200" });
  const expenses = await listExpenses(books.rpc, 2027);
  assert.deepEqual(expenses.map((expense) => [expense.categoryName, expense.itcCents]).sort(), [
    ["Client gifts", 650],
    ["Courier and postage", 1300],
  ]);
  const names = (await accountBalances(books.rpc, 2027)).map((balance) => balance.account.name);
  assert.ok(names.includes("Courier and postage") && names.includes("Client gifts"));
});

test("category changes that make no sense are refused", async () => {
  const books = await openTestBooks();
  const refused = (category: Parameters<typeof saveCategory>[1]) =>
    assert.rejects(saveCategory(books.rpc, category), InputError);
  await refused({ code: null, name: "  ", basedOn: "6030" });
  await refused({ code: null, name: "travel", basedOn: "6030" });
  await refused({ code: null, name: "Courier", basedOn: "1010" });
  await refused({ code: null, name: "Courier", basedOn: null });
  await refused({ code: "1010", name: "My bank", basedOn: null });
  await refused({ code: "9999", name: "Nothing", basedOn: null });
  const courier = await saveCategory(books.rpc, { code: null, name: "Courier", basedOn: "6030" });
  await refused({ code: null, name: "Parcels", basedOn: courier });
});
