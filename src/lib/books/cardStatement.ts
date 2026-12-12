import { InputError } from "./errors";
import { toCents } from "./money";

// Reads the activity table of an RBC business credit card statement from its
// lines of text (statementPdf.ts). Pure, so the layout rules are tested without
// a PDF. A statement is only accepted when its lines add up to the balance RBC
// printed, so a line this code failed to read can never go unnoticed.

export type StatementLineType = "charge" | "refund" | "payment";

export interface StatementLine {
  /** RBC's own number for the transaction; the same charge always has the same one. */
  reference: string;
  /** The day the card was used (not the day RBC posted it). */
  date: string;
  description: string;
  type: StatementLineType;
  /** Always positive; `type` says which way the money went. */
  amountCents: number;
  /** Set when the charge was made in another currency, e.g. "USD 16.95". */
  foreignAmount: string | null;
}

export interface CardStatement {
  periodEnd: string;
  previousBalanceCents: number;
  newBalanceCents: number;
  lines: StatementLine[];
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTH = `(${MONTHS.join("|")})`;
const MONEY = String.raw`(-?\$[\d,]+\.\d{2})`;

const PERIOD = new RegExp(`^STATEMENT FROM .+ TO ${MONTH} (\\d{1,2}), (\\d{4})$`);
const PREVIOUS_BALANCE = new RegExp(`^PREVIOUS STATEMENT BALANCE ${MONEY}( CR)?$`);
const NEW_BALANCE = new RegExp(`^NEW BALANCE ${MONEY}( CR)?$`);
const ACTIVITY = new RegExp(`^${MONTH} (\\d{2}) ${MONTH} (\\d{2}) (.+) ${MONEY}$`);
const REFERENCE = /^\d{23}$/;
const FOREIGN = /^Foreign Currency - ([A-Z]{3} [\d,.]+) Exchange rate/;
const PAYMENT = /^PAYMENT - THANK YOU/;

function signedCents(printed: string, credit = false): number {
  const cents = toCents(printed.replace("-", ""));
  return printed.startsWith("-") || credit ? -cents : cents;
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const NOT_A_STATEMENT =
  "This does not look like an RBC business credit card statement. Download the statement PDF from RBC and try again.";

export function readCardStatement(rows: string[]): CardStatement {
  let periodEnd: { year: number; month: number; day: number } | null = null;
  let previousBalanceCents: number | null = null;
  let newBalanceCents: number | null = null;
  const lines: StatementLine[] = [];
  // The reference number and the foreign-currency note are printed on their
  // own lines under the charge they belong to.
  let open: (Omit<StatementLine, "reference"> & { reference: string | null }) | null = null;

  const close = () => {
    if (!open) return;
    if (!open.reference) throw new InputError(`Could not read the reference number of "${open.description}". Nothing was read.`);
    lines.push({ ...open, reference: open.reference });
    open = null;
  };

  for (const row of rows) {
    const period = PERIOD.exec(row);
    if (period) {
      periodEnd ??= { year: Number(period[3]), month: MONTHS.indexOf(period[1]!) + 1, day: Number(period[2]) };
      continue;
    }
    const previous = PREVIOUS_BALANCE.exec(row);
    if (previous) {
      previousBalanceCents ??= signedCents(previous[1]!, Boolean(previous[2]));
      continue;
    }
    const balance = NEW_BALANCE.exec(row);
    if (balance) {
      close();
      newBalanceCents ??= signedCents(balance[1]!, Boolean(balance[2]));
      continue;
    }

    const activity = ACTIVITY.exec(row);
    if (activity) {
      close();
      if (!periodEnd) throw new InputError(NOT_A_STATEMENT);
      const month = MONTHS.indexOf(activity[1]!) + 1;
      const day = Number(activity[2]);
      // The table prints no year. A December charge on a January statement
      // belongs to the year before the statement's.
      const afterPeriodEnd = month > periodEnd.month || (month === periodEnd.month && day > periodEnd.day);
      const description = activity[5]!;
      const cents = signedCents(activity[6]!);
      open = {
        reference: null,
        date: isoDate(afterPeriodEnd ? periodEnd.year - 1 : periodEnd.year, month, day),
        description,
        type: cents > 0 ? "charge" : PAYMENT.test(description) ? "payment" : "refund",
        amountCents: Math.abs(cents),
        foreignAmount: null,
      };
      continue;
    }

    if (!open) continue;
    if (REFERENCE.test(row)) open.reference ??= row;
    const foreign = FOREIGN.exec(row);
    if (foreign) open.foreignAmount = foreign[1]!;
  }
  close();

  if (!periodEnd || previousBalanceCents === null || newBalanceCents === null) throw new InputError(NOT_A_STATEMENT);

  const activityCents = lines.reduce(
    (total, line) => total + (line.type === "charge" ? line.amountCents : -line.amountCents),
    0,
  );
  if (previousBalanceCents + activityCents !== newBalanceCents) {
    throw new InputError(
      "The lines read from this statement do not add up to its new balance, so some of it was not read correctly. Nothing was read.",
    );
  }
  if (new Set(lines.map((line) => line.reference)).size !== lines.length) {
    throw new InputError("Two lines on this statement have the same reference number. Nothing was read.");
  }

  return {
    periodEnd: isoDate(periodEnd.year, periodEnd.month, periodEnd.day),
    previousBalanceCents,
    newBalanceCents,
    lines,
  };
}

/**
 * What a vendor is remembered by between statements. RBC prints the same text
 * for the same merchant each month, apart from long order numbers.
 */
export function vendorKey(description: string): string {
  return description.toUpperCase().replace(/\d{5,}/g, "").replace(/\s+/g, " ").trim();
}
