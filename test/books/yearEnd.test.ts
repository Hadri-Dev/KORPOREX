import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { test } from "node:test";
import { quarterOf } from "../../src/lib/books/hst";
import { accountBalances, addExpense, addSale, markFiled, voidEntry, type BooksRpc } from "../../src/lib/books/store";
import { buildYearEndWorkbook } from "../../src/lib/books/yearEnd";
import { openTestBooks } from "./testBooks";

async function booksWithTwoYears(): Promise<BooksRpc> {
  const { rpc } = await openTestBooks();
  const sale = (date: string, subtotalCents: number, taxCents: number) =>
    addSale(rpc, { date, customer: "Client", province: "ON", subtotalCents, taxCents, depositTo: "1010", note: "" });
  const expense = (date: string, totalCents: number, taxCents: number) =>
    addExpense(rpc, {
      date,
      vendor: "Vendor",
      category: "6020",
      totalCents,
      taxCents,
      paidFrom: "1010",
      note: "",
      receiptId: null,
    });

  await sale("2026-11-01", 100000, 13000);
  await expense("2026-11-15", 33900, 3900);
  await sale("2027-02-01", 50000, 6500);
  await expense("2027-02-10", 11300, 1300);
  await voidEntry(rpc, await expense("2027-02-11", 22600, 2600), "Duplicate");
  return rpc;
}

test("the trial balance balances and earlier years' profit sits in retained earnings", async () => {
  const rpc = await booksWithTwoYears();
  const balances = await accountBalances(rpc, 2027);
  const closing = (code: string) => balances.find((row) => row.account.code === code)?.closingCents ?? 0;

  assert.equal(
    balances.reduce((sum, row) => sum + row.closingCents, 0),
    0,
  );
  assert.equal(closing("4000"), -50000, "only this year's revenue");
  assert.equal(closing("6020"), 10000, "only this year's expenses, cancelled one netted out");
  assert.equal(closing("3600"), -70000, "2026 profit: 1,000.00 revenue less 300.00 expense");
  assert.equal(closing("1010"), 113000 - 33900 + 56500 - 11300);
});

test("the Excel package has every sheet, and its trial balance totals agree", async () => {
  const rpc = await booksWithTwoYears();
  await markFiled(rpc, quarterOf(2026, 4), "2027-01-05");
  await markFiled(rpc, quarterOf(2027, 1), "2027-04-05");

  const file = await buildYearEndWorkbook(rpc, 2027);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  assert.deepEqual(
    workbook.worksheets.map((sheet) => sheet.name),
    ["Trial balance", "General ledger", "Expenses", "Sales", "HST returns"],
  );

  const trialBalance = workbook.getWorksheet("Trial balance");
  assert.ok(trialBalance);
  const totals = trialBalance.getRow(trialBalance.rowCount);
  assert.equal(totals.getCell(2).value, "Total");
  assert.equal(totals.getCell(4).value, totals.getCell(5).value);
  assert.ok(Number(totals.getCell(4).value) > 0);

  const expenses = workbook.getWorksheet("Expenses");
  assert.ok(expenses);
  assert.equal(expenses.rowCount, 5, "four heading rows plus the one expense that was not cancelled");
  assert.equal(expenses.getRow(5).getCell(1).value, "2027-02-10");
  assert.equal(expenses.getRow(5).getCell(5).value, 113);
  assert.equal(expenses.getRow(5).getCell(6).value, 13);

  const returns = workbook.getWorksheet("HST returns");
  assert.ok(returns);
  assert.equal(returns.rowCount, 5, "only the 2027 return; Q4 2026 belongs to last year's package");
  assert.equal(returns.getRow(5).getCell(1).value, "2027-01-01 to 2027-03-31");
});
