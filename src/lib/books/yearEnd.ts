import ExcelJS from "exceljs";
import { toDollars } from "./money";
import {
  accountBalances,
  filedReturns,
  ledgerLines,
  listExpenses,
  listSales,
  type AccountBalance,
  type BooksRpc,
  type LedgerLine,
} from "./store";

// The Excel package the accountant needs for the year end and the T2: trial
// balance, general ledger, expenses, sales and the GST/HST returns filed.

const COMPANY = "Korporex Business Solutions Inc.";
const MONEY_FORMAT = "#,##0.00;[Red]-#,##0.00";

const debit = (cents: number) => (cents > 0 ? toDollars(cents) : null);
const credit = (cents: number) => (cents < 0 ? toDollars(-cents) : null);

export function startSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  subtitle: string,
  columns: { header: string; width: number; money?: true }[],
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(name);
  sheet.addRow([COMPANY]).font = { bold: true, size: 13 };
  sheet.addRow([subtitle]);
  sheet.addRow([]);
  sheet.addRow(columns.map((column) => column.header)).font = { bold: true };
  columns.forEach((column, index) => {
    const sheetColumn = sheet.getColumn(index + 1);
    sheetColumn.width = column.width;
    if (column.money) sheetColumn.numFmt = MONEY_FORMAT;
  });
  sheet.views = [{ state: "frozen", ySplit: 4 }];
  return sheet;
}

function addTrialBalance(workbook: ExcelJS.Workbook, balances: AccountBalance[], year: number): void {
  const sheet = startSheet(workbook, "Trial balance", `Trial balance as at ${year}-12-31`, [
    { header: "Account", width: 10 },
    { header: "Name", width: 44 },
    { header: "GIFI", width: 8 },
    { header: "Debit", width: 16, money: true },
    { header: "Credit", width: 16, money: true },
  ]);
  let debits = 0;
  let credits = 0;
  for (const { account, closingCents } of balances) {
    if (closingCents === 0) continue;
    sheet.addRow([account.code, account.name, account.gifi, debit(closingCents), credit(closingCents)]);
    if (closingCents > 0) debits += closingCents;
    else credits -= closingCents;
  }
  sheet.addRow(["", "Total", "", toDollars(debits), toDollars(credits)]).font = { bold: true };
}

function addGeneralLedger(
  workbook: ExcelJS.Workbook,
  balances: AccountBalance[],
  lines: LedgerLine[],
  year: number,
): void {
  const sheet = startSheet(workbook, "General ledger", `General ledger, ${year}-01-01 to ${year}-12-31`, [
    { header: "Account", width: 10 },
    { header: "Name", width: 38 },
    { header: "Date", width: 12 },
    { header: "Entry", width: 8 },
    { header: "Type", width: 14 },
    { header: "Paid to / from", width: 28 },
    { header: "Description", width: 36 },
    { header: "Debit", width: 14, money: true },
    { header: "Credit", width: 14, money: true },
    { header: "Balance", width: 16, money: true },
  ]);
  const linesByAccount = new Map<string, LedgerLine[]>();
  for (const line of lines) {
    const list = linesByAccount.get(line.account) ?? [];
    list.push(line);
    linesByAccount.set(line.account, list);
  }
  for (const { account, openingCents, closingCents } of balances) {
    const label = (text: string, cents: number) =>
      (sheet.addRow([account.code, account.name, "", "", "", "", text, null, null, toDollars(cents)]).font = {
        bold: true,
      });
    label("Opening balance", openingCents);
    let runningCents = openingCents;
    for (const line of linesByAccount.get(account.code) ?? []) {
      runningCents += line.amountCents;
      sheet.addRow([
        account.code,
        account.name,
        line.date,
        line.entryId,
        line.kind,
        line.counterparty,
        line.description,
        debit(line.amountCents),
        credit(line.amountCents),
        toDollars(runningCents),
      ]);
    }
    label("Closing balance", closingCents);
    sheet.addRow([]);
  }
}

async function addExpenses(workbook: ExcelJS.Workbook, rpc: BooksRpc, year: number): Promise<void> {
  const sheet = startSheet(workbook, "Expenses", `Expenses, ${year} (cancelled entries left out)`, [
    { header: "Date", width: 12 },
    { header: "Paid to", width: 30 },
    { header: "Category", width: 38 },
    { header: "GIFI", width: 8 },
    { header: "Total paid", width: 14, money: true },
    { header: "GST/HST claimed (ITC)", width: 20, money: true },
    { header: "Net expense", width: 14, money: true },
    { header: "Paid from", width: 32 },
    { header: "Note", width: 36 },
    { header: "Receipt file", width: 36 },
  ]);
  const expenses = (await listExpenses(rpc, year)).filter((expense) => !expense.voided).reverse();
  for (const expense of expenses) {
    sheet.addRow([
      expense.date,
      expense.vendor,
      expense.categoryName,
      expense.gifi,
      toDollars(expense.totalCents),
      toDollars(expense.itcCents),
      toDollars(expense.totalCents - expense.itcCents),
      expense.paidFromName,
      expense.note,
      expense.receipt?.name ?? "",
    ]);
  }
}

async function addSales(workbook: ExcelJS.Workbook, rpc: BooksRpc, year: number): Promise<void> {
  const sheet = startSheet(workbook, "Sales", `Sales, ${year} (cancelled entries left out)`, [
    { header: "Date", width: 12 },
    { header: "Customer", width: 32 },
    { header: "Province", width: 16 },
    { header: "Before tax", width: 14, money: true },
    { header: "GST/HST", width: 14, money: true },
    { header: "Total", width: 14, money: true },
    { header: "Deposited to", width: 28 },
    { header: "Note", width: 36 },
  ]);
  const sales = (await listSales(rpc, year)).filter((sale) => !sale.voided).reverse();
  for (const sale of sales) {
    sheet.addRow([
      sale.date,
      sale.customer,
      sale.province,
      toDollars(sale.subtotalCents),
      toDollars(sale.taxCents),
      toDollars(sale.subtotalCents + sale.taxCents),
      sale.depositToName,
      sale.note,
    ]);
  }
}

async function addHstReturns(workbook: ExcelJS.Workbook, rpc: BooksRpc, year: number): Promise<void> {
  const returns = await filedReturns(rpc, year);
  const lineNumbers = returns[0]?.lines.map((line) => line.line) ?? [];
  const sheet = startSheet(workbook, "HST returns", `GST/HST returns marked as filed, ${year}`, [
    { header: "Period", width: 26 },
    { header: "Filed on", width: 12 },
    ...lineNumbers.map((line) => ({ header: `Line ${line}`, width: 14, money: true as const })),
  ]);
  for (const filed of returns) {
    sheet.addRow([filed.period, filed.filedOn, ...filed.lines.map((line) => toDollars(line.cents))]);
  }
}

export async function buildYearEndWorkbook(rpc: BooksRpc, year: number): Promise<Buffer> {
  const [balances, lines] = await Promise.all([accountBalances(rpc, year), ledgerLines(rpc, year)]);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = COMPANY;
  addTrialBalance(workbook, balances, year);
  addGeneralLedger(workbook, balances, lines, year);
  await addExpenses(workbook, rpc, year);
  await addSales(workbook, rpc, year);
  await addHstReturns(workbook, rpc, year);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
