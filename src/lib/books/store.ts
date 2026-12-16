import {
  HST_COLLECTED_ACCOUNT,
  HST_OWING_ACCOUNT,
  ITC_ACCOUNT,
  RETAINED_EARNINGS_ACCOUNT,
  SERVICE_REVENUE_ACCOUNT,
  buildChart,
  isProfitAndLoss,
  type Account,
  type CategoryChange,
  type Chart,
} from "./chart";
import { InputError } from "./errors";
import { yearRange } from "./dates";
import {
  expenseEntry,
  expenseView,
  saleEntry,
  saleView,
  transferEntry,
  transferView,
  type EntryDraft,
  type EntryKind,
  type ExpenseView,
  type NewExpense,
  type NewSale,
  type NewTransfer,
  type SaleView,
  type StoredEntry,
  type TransferView,
} from "./entries";
import { previousQuarter, returnLines, type HstReport, type HstTotals, type Quarter, type ReturnLine } from "./hst";

// Everything the books read or write goes through one database function call
// (the books files in supabase/migrations), so each write is all-or-nothing and no
// list is cut short by the API's row limit. The caller is passed in: the app
// passes Supabase (supabaseRpc.ts), the tests pass a real Postgres engine.

export type BooksRpc = <T>(fn: string, args: Record<string, unknown>) => Promise<T>;

/** The built-in chart with the owner's renamed and added expense categories. */
export async function loadChart(rpc: BooksRpc): Promise<Chart> {
  return buildChart(await rpc<CategoryChange[]>("books_list_categories", {}));
}

/**
 * Renames an expense category (code given) or adds one modelled on the
 * built-in category it is most like (code null). Returns the category's code.
 */
export async function saveCategory(
  rpc: BooksRpc,
  category: { code: string | null; name: string; basedOn: string | null },
): Promise<string> {
  const chart = await loadChart(rpc);
  const name = category.name.trim();
  if (!name) throw new InputError("Enter a name for the category");
  const taken = chart.accounts.find(
    (account) => account.code !== category.code && account.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new InputError(`"${taken.name}" already exists`);

  if (category.code !== null) {
    if (!chart.require(category.code).expense) throw new InputError("Only expense categories can be renamed");
    return rpc<string>("books_save_category", { p_code: category.code, p_name: name, p_based_on: null });
  }
  const model = chart.find(category.basedOn ?? "");
  if (!model?.expense || model.basedOn) throw new InputError("Choose the category it is most like");
  return rpc<string>("books_save_category", { p_code: null, p_name: name, p_based_on: model.code });
}

function post(rpc: BooksRpc, entry: EntryDraft): Promise<number> {
  return rpc<number>("books_post_entry", {
    p_date: entry.date,
    p_kind: entry.kind,
    p_description: entry.description,
    p_counterparty: entry.counterparty,
    p_province: entry.province,
    p_postings: entry.postings,
    p_receipt_id: entry.receiptId,
  });
}

export const addExpense = async (rpc: BooksRpc, expense: NewExpense) =>
  post(rpc, expenseEntry(await loadChart(rpc), expense));
export const addSale = async (rpc: BooksRpc, sale: NewSale) => post(rpc, saleEntry(await loadChart(rpc), sale));
export const addTransfer = async (rpc: BooksRpc, transfer: NewTransfer) =>
  post(rpc, transferEntry(await loadChart(rpc), transfer));

/**
 * Corrects an expense. The records are never rewritten: the old entry is
 * cancelled and the corrected one posted in its place, in one step. Its receipt
 * stays attached. If the old entry was on a filed GST/HST return, the
 * difference is picked up by the next return.
 */
export async function replaceExpense(
  rpc: BooksRpc,
  entryId: number,
  expense: Omit<NewExpense, "receiptId">,
): Promise<number> {
  const entry = expenseEntry(await loadChart(rpc), { ...expense, receiptId: null });
  return rpc<number>("books_replace_entry", {
    p_entry_id: entryId,
    p_date: entry.date,
    p_description: entry.description,
    p_counterparty: entry.counterparty,
    p_province: entry.province,
    p_postings: entry.postings,
  });
}

/**
 * Cancels an entry by posting its mirror image. If the original was already
 * on a filed GST/HST return, the reversal is picked up by the next return.
 */
export function voidEntry(rpc: BooksRpc, entryId: number, reason: string): Promise<number> {
  return rpc<number>("books_void_entry", { p_entry_id: entryId, p_reason: reason });
}

function listEntries(rpc: BooksRpc, kind: EntryKind, year: number): Promise<StoredEntry[]> {
  const { start, end } = yearRange(year);
  return rpc<StoredEntry[]>("books_list_entries", { p_kind: kind, p_start: start, p_end: end });
}

export async function listExpenses(rpc: BooksRpc, year: number): Promise<ExpenseView[]> {
  const [chart, entries] = await Promise.all([loadChart(rpc), listEntries(rpc, "expense", year)]);
  return entries.map((entry) => expenseView(chart, entry));
}

export async function listSales(rpc: BooksRpc, year: number): Promise<SaleView[]> {
  const [chart, entries] = await Promise.all([loadChart(rpc), listEntries(rpc, "sale", year)]);
  return entries.map((entry) => saleView(chart, entry));
}

export async function listTransfers(rpc: BooksRpc, year: number): Promise<TransferView[]> {
  return (await listEntries(rpc, "transfer", year)).map(transferView);
}

// ---- Receipts ---------------------------------------------------------------

export interface ReceiptRecord {
  id: number;
  name: string;
  storedPath: string;
}

export interface WaitingReceipt {
  id: number;
  name: string;
  uploadedAt: string;
}

export function findReceipt(
  rpc: BooksRpc,
  by: { id: number } | { sha256: string },
): Promise<ReceiptRecord | null> {
  return rpc<ReceiptRecord | null>("books_find_receipt", {
    p_id: "id" in by ? by.id : null,
    p_sha256: "sha256" in by ? by.sha256 : null,
  });
}

export function addReceipt(
  rpc: BooksRpc,
  receipt: { name: string; storedPath: string; sha256: string },
): Promise<{ id: number; name: string; duplicate: boolean }> {
  return rpc("books_add_receipt", { p_name: receipt.name, p_path: receipt.storedPath, p_sha256: receipt.sha256 });
}

/** Takes a waiting receipt out of the records and returns where its file is stored. Refused for an attached one. */
export function removeWaitingReceipt(rpc: BooksRpc, receiptId: number): Promise<string> {
  return rpc<string>("books_remove_waiting_receipt", { p_id: receiptId });
}

/** Receipts that were uploaded but are not attached to an expense yet. */
export function waitingReceipts(rpc: BooksRpc): Promise<WaitingReceipt[]> {
  return rpc<WaitingReceipt[]>("books_waiting_receipts", {});
}

// ---- GST/HST ----------------------------------------------------------------

function periodArgs(period: Quarter, today: string): Record<string, unknown> {
  const previous = previousQuarter(period);
  return {
    p_start: period.start,
    p_end: period.end,
    p_today: today,
    p_previous_end: previous.end,
    p_label: period.label,
    p_previous_label: previous.label,
    p_revenue_accounts: [SERVICE_REVENUE_ACCOUNT],
    p_collected_account: HST_COLLECTED_ACCOUNT,
    p_itc_account: ITC_ACCOUNT,
  };
}

export async function hstReport(rpc: BooksRpc, period: Quarter, today: string): Promise<HstReport> {
  const report = await rpc<HstTotals & { filedOn: string | null; lateEntryCount: number; blocker: string | null }>(
    "books_hst_report",
    periodArgs(period, today),
  );
  return {
    period,
    filedOn: report.filedOn,
    lines: returnLines(report),
    lateEntryCount: report.lateEntryCount,
    blocker: report.blocker,
  };
}

/** Locks the quarter as filed. See books_mark_filed for what that does. */
export async function markFiled(rpc: BooksRpc, period: Quarter, today: string): Promise<void> {
  await rpc<number>("books_mark_filed", { ...periodArgs(period, today), p_owing_account: HST_OWING_ACCOUNT });
}

/** Years the owner has closed: nothing dated in them can be added, corrected or cancelled. */
export function closedYears(rpc: BooksRpc): Promise<number[]> {
  return rpc<number[]>("books_closed_years", {});
}

export async function closeYear(rpc: BooksRpc, year: number, today: string): Promise<void> {
  await rpc("books_close_year", { p_year: year, p_today: today });
}

export async function reopenYear(rpc: BooksRpc, year: number): Promise<void> {
  await rpc("books_reopen_year", { p_year: year });
}

export interface FiledReturn {
  period: string;
  filedOn: string;
  lines: ReturnLine[];
}

export async function filedReturns(rpc: BooksRpc, year: number): Promise<FiledReturn[]> {
  const { start, end } = yearRange(year);
  const rows = await rpc<(HstTotals & { periodStart: string; periodEnd: string; filedOn: string })[]>(
    "books_filed_returns",
    { p_start: start, p_end: end },
  );
  return rows.map((row) => ({
    period: `${row.periodStart} to ${row.periodEnd}`,
    filedOn: row.filedOn,
    lines: returnLines(row),
  }));
}

// ---- Year end ---------------------------------------------------------------

export interface AccountBalance {
  account: Account;
  openingCents: number;
  movementCents: number;
  closingCents: number;
}

/**
 * Balances for a fiscal year. Revenue and expense accounts start each year at
 * zero, and the profit of earlier years is shown inside retained earnings. The
 * books hold no closing entries, so this is worked out each time it is asked for.
 */
export async function accountBalances(rpc: BooksRpc, year: number): Promise<AccountBalance[]> {
  const { start, end } = yearRange(year);
  const [chart, sums] = await Promise.all([
    loadChart(rpc),
    rpc<{ account: string; beforeCents: number; duringCents: number }[]>("books_account_sums", {
      p_start: start,
      p_end: end,
    }),
  ]);
  const byAccount = new Map(sums.map((sum) => [sum.account, sum]));

  let priorYearsProfitAndLoss = 0;
  for (const account of chart.accounts) {
    if (isProfitAndLoss(account)) priorYearsProfitAndLoss += byAccount.get(account.code)?.beforeCents ?? 0;
  }

  const balances: AccountBalance[] = [];
  for (const account of chart.accounts) {
    const sum = byAccount.get(account.code);
    const movementCents = sum?.duringCents ?? 0;
    let openingCents = isProfitAndLoss(account) ? 0 : (sum?.beforeCents ?? 0);
    if (account.code === RETAINED_EARNINGS_ACCOUNT) openingCents += priorYearsProfitAndLoss;
    if (openingCents === 0 && movementCents === 0) continue;
    balances.push({ account, openingCents, movementCents, closingCents: openingCents + movementCents });
  }
  return balances;
}

/** What one account holds at the end of a day (positive = debit balance). */
export async function accountBalanceOn(rpc: BooksRpc, account: string, date: string): Promise<number> {
  const sums = await rpc<{ account: string; beforeCents: number; duringCents: number }[]>("books_account_sums", {
    p_start: date,
    p_end: date,
  });
  const sum = sums.find((candidate) => candidate.account === account);
  return (sum?.beforeCents ?? 0) + (sum?.duringCents ?? 0);
}

export interface LedgerLine {
  account: string;
  date: string;
  entryId: number;
  kind: string;
  description: string;
  counterparty: string;
  amountCents: number;
}

export function ledgerLines(rpc: BooksRpc, year: number): Promise<LedgerLine[]> {
  const { start, end } = yearRange(year);
  return rpc<LedgerLine[]>("books_ledger_lines", { p_start: start, p_end: end });
}
