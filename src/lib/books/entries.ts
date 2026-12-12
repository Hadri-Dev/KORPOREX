import {
  HST_COLLECTED_ACCOUNT,
  ITC_ACCOUNT,
  MONEY_MOVES,
  SALE_REGIONS,
  SERVICE_REVENUE_ACCOUNT,
  findAccount,
  requireAccount,
} from "./chart";
import { requireIsoDate } from "./dates";
import { InputError } from "./errors";

// Turns what the owner typed into a balanced double-entry record. Pure: no
// database here, so every rule can be tested on its own. Debits are positive,
// credits negative, and every entry sums to zero.

export type EntryKind = "expense" | "sale" | "transfer";

export interface Posting {
  account: string;
  amountCents: number;
}

export interface EntryDraft {
  date: string;
  kind: EntryKind;
  description: string;
  counterparty: string;
  province: string;
  postings: Posting[];
  receiptId: number | null;
}

function draft(fields: Omit<EntryDraft, "province" | "receiptId"> & Partial<EntryDraft>): EntryDraft {
  requireIsoDate(fields.date);
  const postings = fields.postings.filter((posting) => posting.amountCents !== 0);
  for (const posting of postings) {
    requireAccount(posting.account);
    if (!Number.isSafeInteger(posting.amountCents)) throw new Error("Posting amounts must be whole cents");
  }
  const sum = postings.reduce((total, posting) => total + posting.amountCents, 0);
  if (sum !== 0) throw new Error(`Entry does not balance (off by ${sum} cents)`);
  return { province: "", receiptId: null, ...fields, postings };
}

export interface NewExpense {
  date: string;
  vendor: string;
  category: string;
  /** What was actually paid, GST/HST included. */
  totalCents: number;
  /** GST/HST shown on the receipt (0 when none was charged). */
  taxCents: number;
  paidFrom: string;
  note: string;
  receiptId: number | null;
}

export function expenseEntry(expense: NewExpense): EntryDraft {
  if (!expense.vendor) throw new InputError("Enter who was paid");
  const category = requireAccount(expense.category);
  if (!category.expense) throw new InputError(`"${category.name}" is not an expense category`);
  if (!requireAccount(expense.paidFrom).paysExpenses) throw new InputError("Choose how this was paid");
  if (expense.totalCents <= 0) throw new InputError("The total must be more than zero");
  if (expense.taxCents < 0 || expense.taxCents >= expense.totalCents) {
    throw new InputError("The GST/HST must be less than the total");
  }

  // The part of the tax that cannot be claimed back stays in the expense itself.
  const claimableCents = Math.round((expense.taxCents * category.expense.itcPercent) / 100);
  return draft({
    date: expense.date,
    kind: "expense",
    description: expense.note,
    counterparty: expense.vendor,
    receiptId: expense.receiptId,
    postings: [
      { account: category.code, amountCents: expense.totalCents - claimableCents },
      { account: ITC_ACCOUNT, amountCents: claimableCents },
      { account: expense.paidFrom, amountCents: -expense.totalCents },
    ],
  });
}

/** Money a vendor gave back: the mirror image of the expense it undoes. */
export function refundEntry(refund: NewExpense): EntryDraft {
  const expense = expenseEntry(refund);
  return {
    ...expense,
    postings: expense.postings.map((posting) => ({ ...posting, amountCents: -posting.amountCents })),
  };
}

export interface NewSale {
  date: string;
  customer: string;
  province: string;
  subtotalCents: number;
  taxCents: number;
  depositTo: string;
  note: string;
}

export function saleEntry(sale: NewSale): EntryDraft {
  if (!sale.customer) throw new InputError("Enter the customer");
  if (!SALE_REGIONS.includes(sale.province)) throw new InputError("Choose the customer's province");
  if (!requireAccount(sale.depositTo).receivesSales) throw new InputError("Choose where the money went");
  if (sale.subtotalCents <= 0) throw new InputError("The amount before tax must be more than zero");
  if (sale.taxCents < 0) throw new InputError("The GST/HST cannot be negative");

  return draft({
    date: sale.date,
    kind: "sale",
    description: sale.note,
    counterparty: sale.customer,
    province: sale.province,
    postings: [
      { account: sale.depositTo, amountCents: sale.subtotalCents + sale.taxCents },
      { account: SERVICE_REVENUE_ACCOUNT, amountCents: -sale.subtotalCents },
      { account: HST_COLLECTED_ACCOUNT, amountCents: -sale.taxCents },
    ],
  });
}

export interface NewTransfer {
  date: string;
  /** One of MONEY_MOVES. */
  moveId: string;
  amountCents: number;
  note: string;
}

export function transferEntry(transfer: NewTransfer): EntryDraft {
  const move = MONEY_MOVES.find((candidate) => candidate.id === transfer.moveId);
  if (!move) throw new InputError("Choose what happened");
  if (transfer.amountCents <= 0) throw new InputError("The amount must be more than zero");

  return draft({
    date: transfer.date,
    kind: "transfer",
    description: transfer.note,
    counterparty: move.label,
    postings: [
      { account: move.debit, amountCents: transfer.amountCents },
      { account: move.credit, amountCents: -transfer.amountCents },
    ],
  });
}

/** An entry as the database returns it (see books_list_entries). */
export interface StoredEntry {
  id: number;
  date: string;
  description: string;
  counterparty: string;
  province: string;
  onFiledReturn: boolean;
  voided: boolean;
  postings: Posting[];
  receipt: { id: number; name: string } | null;
}

function amountOn(postings: Posting[], account: string): number {
  return postings.find((posting) => posting.account === account)?.amountCents ?? 0;
}

export interface ExpenseView {
  id: number;
  date: string;
  vendor: string;
  categoryName: string;
  gifi: string;
  /** Negative when the vendor gave money back. */
  totalCents: number;
  itcCents: number;
  paidFromName: string;
  note: string;
  voided: boolean;
  receipt: { id: number; name: string } | null;
}

export function expenseView(entry: StoredEntry): ExpenseView {
  const categoryPosting = entry.postings.find((posting) => findAccount(posting.account)?.expense);
  const payment = entry.postings.find((posting) => findAccount(posting.account)?.paysExpenses);
  if (!categoryPosting || !payment) throw new Error(`Expense entry ${entry.id} is malformed`);
  const category = requireAccount(categoryPosting.account);
  return {
    id: entry.id,
    date: entry.date,
    vendor: entry.counterparty,
    categoryName: category.name,
    gifi: category.gifi,
    totalCents: -payment.amountCents,
    itcCents: amountOn(entry.postings, ITC_ACCOUNT),
    paidFromName: requireAccount(payment.account).name,
    note: entry.description,
    voided: entry.voided,
    receipt: entry.receipt,
  };
}

export interface SaleView {
  id: number;
  date: string;
  customer: string;
  province: string;
  subtotalCents: number;
  taxCents: number;
  depositToName: string;
  note: string;
  voided: boolean;
}

export function saleView(entry: StoredEntry): SaleView {
  const deposit = entry.postings.find((posting) => posting.amountCents > 0);
  if (!deposit) throw new Error(`Sale entry ${entry.id} is malformed`);
  return {
    id: entry.id,
    date: entry.date,
    customer: entry.counterparty,
    province: entry.province,
    subtotalCents: -amountOn(entry.postings, SERVICE_REVENUE_ACCOUNT),
    taxCents: -amountOn(entry.postings, HST_COLLECTED_ACCOUNT),
    depositToName: requireAccount(deposit.account).name,
    note: entry.description,
    voided: entry.voided,
  };
}

export interface TransferView {
  id: number;
  date: string;
  what: string;
  amountCents: number;
  note: string;
  voided: boolean;
}

export function transferView(entry: StoredEntry): TransferView {
  const received = entry.postings.find((posting) => posting.amountCents > 0);
  if (!received) throw new Error(`Transfer entry ${entry.id} is malformed`);
  return {
    id: entry.id,
    date: entry.date,
    what: entry.counterparty,
    amountCents: received.amountCents,
    note: entry.description,
    voided: entry.voided,
  };
}
