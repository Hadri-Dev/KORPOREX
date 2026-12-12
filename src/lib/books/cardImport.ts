import { vendorKey, type CardStatement, type StatementLine } from "./cardStatement";
import { CARD_PAYMENT_MOVE, CREDIT_CARD_ACCOUNT, type Chart } from "./chart";
import { expenseEntry, refundEntry, transferEntry, type EntryDraft } from "./entries";
import { loadChart, type BooksRpc } from "./store";

// Turns the lines of a credit card statement into entries. The preview only
// reads; nothing is written until the owner confirms the lines they want
// (see supabase/migrations/0010_books_card_statements.sql).

export interface VendorRule {
  vendorKey: string;
  vendorName: string;
  category: string;
  chargesTax: boolean;
}

export interface PreviewLine extends StatementLine {
  /** Already recorded from an earlier upload; it cannot be added twice. */
  inBooks: boolean;
  /** What the owner chose for this vendor last time, if anything. */
  remembered: Omit<VendorRule, "vendorKey"> | null;
}

export interface StatementPreview {
  periodEnd: string;
  newBalanceCents: number;
  lines: PreviewLine[];
}

export async function previewStatement(rpc: BooksRpc, statement: CardStatement): Promise<StatementPreview> {
  const [known, rules] = await Promise.all([
    rpc<string[]>("books_find_card_lines", { p_references: statement.lines.map((line) => line.reference) }),
    rpc<VendorRule[]>("books_find_vendor_rules", {
      p_keys: statement.lines.filter((line) => line.type !== "payment").map((line) => vendorKey(line.description)),
    }),
  ]);
  const inBooks = new Set(known);
  const ruleByKey = new Map(rules.map(({ vendorKey: key, ...rule }) => [key, rule]));
  return {
    periodEnd: statement.periodEnd,
    newBalanceCents: statement.newBalanceCents,
    lines: statement.lines.map((line) => ({
      ...line,
      inBooks: inBooks.has(line.reference),
      remembered: line.type === "payment" ? null : (ruleByKey.get(vendorKey(line.description)) ?? null),
    })),
  };
}

export type CardImportLine =
  | {
      type: "charge" | "refund";
      reference: string;
      date: string;
      /** The text RBC printed; the vendor is remembered by it. */
      statementDescription: string;
      vendor: string;
      category: string;
      totalCents: number;
      taxCents: number;
      foreignAmount: string | null;
    }
  | { type: "payment"; reference: string; date: string; amountCents: number };

function entryFor(chart: Chart, line: CardImportLine): EntryDraft {
  const source = `RBC credit card statement, reference ${line.reference}`;
  if (line.type === "payment") {
    return transferEntry(chart, { date: line.date, moveId: CARD_PAYMENT_MOVE, amountCents: line.amountCents, note: source });
  }
  const build = line.type === "refund" ? refundEntry : expenseEntry;
  return build(chart, {
    date: line.date,
    vendor: line.vendor,
    category: line.category,
    totalCents: line.totalCents,
    taxCents: line.taxCents,
    paidFrom: CREDIT_CARD_ACCOUNT,
    note: line.foreignAmount ? `${source}. Charged in ${line.foreignAmount}` : source,
    receiptId: null,
  });
}

/** Records the chosen lines, all or none, and returns how many were added. */
export async function importCardLines(rpc: BooksRpc, lines: CardImportLine[]): Promise<number> {
  const chart = await loadChart(rpc);
  return rpc<number>("books_import_card_lines", {
    p_lines: lines.map((line) => {
      const entry = entryFor(chart, line);
      return {
        reference: line.reference,
        date: entry.date,
        kind: entry.kind,
        description: entry.description,
        counterparty: entry.counterparty,
        province: entry.province,
        postings: entry.postings,
        // Only a charge teaches the books about a vendor; a refund is the odd one out.
        rule:
          line.type === "charge"
            ? {
                vendorKey: vendorKey(line.statementDescription),
                vendorName: line.vendor,
                category: line.category,
                chargesTax: line.taxCents > 0,
              }
            : null,
      };
    }),
  });
}
