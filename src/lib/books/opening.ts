import { HST_COLLECTED_ACCOUNT, ITC_ACCOUNT, RETAINED_EARNINGS_ACCOUNT, isProfitAndLoss, type Account, type Chart } from "./chart";
import { draft, type StoredEntry } from "./entries";
import { InputError } from "./errors";
import { loadChart, type BooksRpc } from "./store";

// Starting balances: what the company owned and owed on the last day of the
// old books (the QuickBooks Online balance sheet), so these books carry on
// from there instead of from zero. Stored as one entry of kind "opening"
// (supabase/migrations/0012_books_opening_and_backup.sql).

export interface OpeningBalances {
  /** The last day of the old books, e.g. 2026-12-31. */
  date: string;
  /**
   * By account code, the way a balance sheet prints them: what is owned and
   * what is owed are both positive. A negative means the opposite (an
   * overdrawn bank account, a GST/HST refund still to come).
   */
  balances: Record<string, number>;
}

/**
 * The accounts a starting balance can be given for. Retained earnings is left
 * out because it is whatever makes the two sides agree. The two GST/HST
 * working accounts are left out because the return is built from them: tax
 * owing or due back at the start goes in "GST/HST owing to CRA" as one figure.
 */
export function openingAccounts(chart: Chart): Account[] {
  const worked = [RETAINED_EARNINGS_ACCOUNT, ITC_ACCOUNT, HST_COLLECTED_ACCOUNT];
  return chart.accounts.filter((account) => !isProfitAndLoss(account) && !worked.includes(account.code));
}

const sideOf = (account: Account) => (account.type === "asset" ? 1 : -1);

function openingPostings(chart: Chart, opening: OpeningBalances) {
  const allowed = new Map(openingAccounts(chart).map((account) => [account.code, account]));
  const postings = Object.entries(opening.balances).map(([code, cents]) => {
    const account = allowed.get(code);
    if (!account) throw new InputError(`"${code}" cannot be given a starting balance`);
    if (!Number.isSafeInteger(cents)) throw new InputError(`The balance of ${account.name} is not a valid amount`);
    return { account: code, amountCents: sideOf(account) * cents };
  });
  const retained = -postings.reduce((total, posting) => total + posting.amountCents, 0);
  return [...postings, { account: RETAINED_EARNINGS_ACCOUNT, amountCents: retained }];
}

/** Retained earnings implied by the balances: what is owned, less what is owed, less share capital. */
export function impliedRetainedEarnings(chart: Chart, opening: OpeningBalances): number {
  return -(openingPostings(chart, opening).at(-1)?.amountCents ?? 0);
}

/** Saves the starting balances, replacing any saved before. */
export async function setOpening(rpc: BooksRpc, opening: OpeningBalances): Promise<number> {
  const chart = await loadChart(rpc);
  const entry = draft(chart, {
    date: opening.date,
    kind: "opening",
    description: "",
    counterparty: "",
    postings: openingPostings(chart, opening),
  });
  if (entry.postings.length < 2) throw new InputError("Enter at least one balance");
  return rpc<number>("books_set_opening", { p_date: entry.date, p_postings: entry.postings });
}

export interface SavedOpening extends OpeningBalances {
  retainedEarningsCents: number;
}

/** The starting balances in force, or null when none have been entered. */
export async function currentOpening(rpc: BooksRpc): Promise<SavedOpening | null> {
  const [chart, entries] = await Promise.all([
    loadChart(rpc),
    rpc<StoredEntry[]>("books_list_entries", { p_kind: "opening", p_start: "1900-01-01", p_end: "2999-12-31" }),
  ]);
  const entry = entries.find((candidate) => !candidate.voided);
  if (!entry) return null;
  const balances: Record<string, number> = {};
  let retainedEarningsCents = 0;
  for (const posting of entry.postings) {
    if (posting.account === RETAINED_EARNINGS_ACCOUNT) retainedEarningsCents = -posting.amountCents;
    else balances[posting.account] = sideOf(chart.require(posting.account)) * posting.amountCents;
  }
  return { date: entry.date, balances, retainedEarningsCents };
}
