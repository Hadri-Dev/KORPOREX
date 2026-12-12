import { InputError } from "./errors";

export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";

export interface Account {
  code: string;
  name: string;
  type: AccountType;
  /** CRA General Index of Financial Information code; the accountant uses it for the T2. */
  gifi: string;
  /** Expenses can be paid out of this account. */
  paysExpenses?: true;
  /** Sales money can land in this account. */
  receivesSales?: true;
  /**
   * Expense categories only. itcPercent is the share of the GST/HST paid that
   * can be claimed back (meals and entertainment are limited to 50%).
   */
  expense?: { itcPercent: 0 | 50 | 100; usuallyHasHst: boolean };
  /** An expense category the owner added (see buildChart). */
  basedOn?: string;
}

export const ONTARIO_HST_PERCENT = 13;

export const ITC_ACCOUNT = "1210";
export const CREDIT_CARD_ACCOUNT = "2100";
/** The "Other money" movement that pays the credit card (see MONEY_MOVES). */
export const CARD_PAYMENT_MOVE = "card-payment";
export const HST_OWING_ACCOUNT = "2300";
export const HST_COLLECTED_ACCOUNT = "2310";
/** Quebec sales tax collected. It is owed to Revenu Québec, never to CRA, so it stays off the GST/HST return. */
export const QST_COLLECTED_ACCOUNT = "2320";
export const STRIPE_ACCOUNT = "1050";
export const PAYMENT_FEES_ACCOUNT = "6070";
/** The "Other money" movement for a Stripe payout landing at RBC (see MONEY_MOVES). */
export const STRIPE_PAYOUT_MOVE = "stripe-payout";
export const RETAINED_EARNINGS_ACCOUNT = "3600";
export const SERVICE_REVENUE_ACCOUNT = "4000";

const taxed = { itcPercent: 100, usuallyHasHst: true } as const;
const untaxed = { itcPercent: 100, usuallyHasHst: false } as const;

/**
 * The built-in chart of accounts. It lives in code so every report agrees on
 * GIFI codes and tax treatment. The owner can rename any expense category and
 * add their own; those changes are stored in the database and layered on top
 * by buildChart. Code never reads this list directly: it asks a Chart.
 */
const ACCOUNTS: readonly Account[] = [
  { code: "1010", name: "RBC chequing account", type: "asset", gifi: "1002", paysExpenses: true, receivesSales: true },
  { code: STRIPE_ACCOUNT, name: "Stripe balance", type: "asset", gifi: "1000", receivesSales: true },
  { code: ITC_ACCOUNT, name: "GST/HST paid on purchases (ITCs)", type: "asset", gifi: "1066" },
  { code: CREDIT_CARD_ACCOUNT, name: "RBC credit card", type: "liability", gifi: "2707", paysExpenses: true },
  { code: HST_OWING_ACCOUNT, name: "GST/HST owing to CRA", type: "liability", gifi: "2680" },
  { code: HST_COLLECTED_ACCOUNT, name: "GST/HST collected on sales", type: "liability", gifi: "2680" },
  { code: QST_COLLECTED_ACCOUNT, name: "QST collected on sales (Quebec)", type: "liability", gifi: "2680" },
  { code: "2700", name: "Due to shareholder (paid personally)", type: "liability", gifi: "2781", paysExpenses: true },
  { code: "3000", name: "Share capital", type: "equity", gifi: "3500" },
  { code: RETAINED_EARNINGS_ACCOUNT, name: "Retained earnings", type: "equity", gifi: "3600" },
  { code: SERVICE_REVENUE_ACCOUNT, name: "Service revenue", type: "revenue", gifi: "8000" },
  { code: "5000", name: "Government filing fees paid for clients", type: "expense", gifi: "8450", expense: untaxed },
  { code: "5010", name: "NUANS and search reports", type: "expense", gifi: "8450", expense: taxed },
  { code: "6000", name: "Advertising and marketing", type: "expense", gifi: "8521", expense: taxed },
  { code: "6010", name: "Meals and entertainment", type: "expense", gifi: "8523", expense: { itcPercent: 50, usuallyHasHst: true } },
  { code: "6020", name: "Software and subscriptions", type: "expense", gifi: "9150", expense: taxed },
  { code: "6030", name: "Office supplies", type: "expense", gifi: "8811", expense: taxed },
  { code: "6040", name: "Professional fees (legal, accounting)", type: "expense", gifi: "8860", expense: taxed },
  { code: "6050", name: "Rent and registered office", type: "expense", gifi: "8910", expense: taxed },
  { code: "6060", name: "Telephone and internet", type: "expense", gifi: "9225", expense: taxed },
  { code: PAYMENT_FEES_ACCOUNT, name: "Bank and payment processing fees", type: "expense", gifi: "8715", expense: untaxed },
  { code: "6080", name: "Insurance", type: "expense", gifi: "8690", expense: untaxed },
  { code: "6090", name: "Business licences and memberships", type: "expense", gifi: "8760", expense: taxed },
  { code: "6100", name: "Travel", type: "expense", gifi: "9200", expense: taxed },
  { code: "6110", name: "Vehicle", type: "expense", gifi: "9281", expense: taxed },
  { code: "6120", name: "Contractors", type: "expense", gifi: "9110", expense: taxed },
  { code: "6130", name: "Wages", type: "expense", gifi: "9060", expense: untaxed },
  { code: "6140", name: "Interest", type: "expense", gifi: "8710", expense: untaxed },
  { code: "6900", name: "Other expenses", type: "expense", gifi: "9270", expense: taxed },
];

/**
 * A change the owner made to the expense categories (table books_categories).
 * basedOn null: a new name for the built-in category with this code.
 * basedOn set: a category the owner added. It is treated like the built-in
 * category it is "most like": same GIFI code for the accountant, same GST/HST
 * treatment.
 */
export interface CategoryChange {
  code: string;
  name: string;
  basedOn: string | null;
}

export interface Chart {
  accounts: readonly Account[];
  find(code: string): Account | undefined;
  require(code: string): Account;
}

export function buildChart(changes: readonly CategoryChange[] = []): Chart {
  const accounts = ACCOUNTS.map((account) => ({ ...account }));
  const byCode = new Map(accounts.map((account) => [account.code, account]));
  for (const change of changes) {
    if (change.basedOn === null) {
      const builtIn = byCode.get(change.code);
      if (builtIn?.expense) builtIn.name = change.name;
      continue;
    }
    const model = ACCOUNTS.find((account) => account.code === change.basedOn);
    if (!model?.expense || byCode.has(change.code)) continue;
    const added: Account = {
      code: change.code,
      name: change.name,
      type: "expense",
      gifi: model.gifi,
      expense: model.expense,
      basedOn: model.code,
    };
    accounts.push(added);
    byCode.set(added.code, added);
  }
  accounts.sort((a, b) => a.code.localeCompare(b.code));
  return {
    accounts,
    find: (code) => byCode.get(code),
    require: (code) => {
      const account = byCode.get(code);
      if (!account) throw new InputError(`Unknown account "${code}"`);
      return account;
    },
  };
}

export function isProfitAndLoss(account: Account): boolean {
  return account.type === "revenue" || account.type === "expense";
}

export interface MoneyMove {
  id: string;
  label: string;
  debit: string;
  credit: string;
}

/**
 * Movements of money that are neither a sale nor an expense, named the way the
 * owner would say them so nobody has to think in debits and credits.
 */
export const MONEY_MOVES: readonly MoneyMove[] = [
  { id: STRIPE_PAYOUT_MOVE, label: "Stripe paid out to the RBC account", debit: "1010", credit: STRIPE_ACCOUNT },
  { id: CARD_PAYMENT_MOVE, label: "Paid the RBC credit card from chequing", debit: CREDIT_CARD_ACCOUNT, credit: "1010" },
  { id: "hst-payment", label: "Paid GST/HST to CRA", debit: HST_OWING_ACCOUNT, credit: "1010" },
  { id: "hst-refund", label: "Received a GST/HST refund from CRA", debit: "1010", credit: HST_OWING_ACCOUNT },
  { id: "owner-in", label: "Owner put money into the business", debit: "1010", credit: "2700" },
  { id: "owner-out", label: "Business paid the owner back", debit: "2700", credit: "1010" },
];

/** Canadian provinces and territories, plus one code for customers outside Canada. */
export const SALE_REGIONS: readonly string[] = [
  "ON", "AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "PE", "QC", "SK", "YT", "Outside Canada",
];
