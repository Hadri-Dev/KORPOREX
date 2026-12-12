// Quarterly GST/HST periods and the lines of CRA's return (form GST34).
// Pure and browser-safe. The figures themselves come from the database
// (books_hst_report in supabase/migrations/0009_books.sql).

export type QuarterNumber = 1 | 2 | 3 | 4;

export interface Quarter {
  year: number;
  quarter: QuarterNumber;
  start: string;
  end: string;
  /** Quarterly filers file and pay within one month of the period end. */
  due: string;
  label: string;
}

const BOUNDS: Record<QuarterNumber, { start: string; end: string; due: string; dueNextYear: boolean }> = {
  1: { start: "01-01", end: "03-31", due: "04-30", dueNextYear: false },
  2: { start: "04-01", end: "06-30", due: "07-31", dueNextYear: false },
  3: { start: "07-01", end: "09-30", due: "10-31", dueNextYear: false },
  4: { start: "10-01", end: "12-31", due: "01-31", dueNextYear: true },
};

export function isQuarterNumber(value: number): value is QuarterNumber {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function quarterOf(year: number, quarter: QuarterNumber): Quarter {
  const bounds = BOUNDS[quarter];
  return {
    year,
    quarter,
    start: `${year}-${bounds.start}`,
    end: `${year}-${bounds.end}`,
    due: `${bounds.dueNextYear ? year + 1 : year}-${bounds.due}`,
    label: `Q${quarter} ${year}`,
  };
}

export function previousQuarter(period: Quarter): Quarter {
  return period.quarter === 1
    ? quarterOf(period.year - 1, 4)
    : quarterOf(period.year, (period.quarter - 1) as QuarterNumber);
}

/** The quarter a YYYY-MM-DD date falls in. */
export function quarterContaining(date: string): Quarter {
  const quarter = Math.ceil(Number(date.slice(5, 7)) / 3);
  return quarterOf(Number(date.slice(0, 4)), isQuarterNumber(quarter) ? quarter : 1);
}

export interface HstTotals {
  salesCents: number;
  collectedCents: number;
  itcCents: number;
}

export interface ReturnLine {
  line: string;
  label: string;
  cents: number;
}

/** The lines of the return, in the order CRA asks for them. */
export function returnLines(totals: HstTotals): ReturnLine[] {
  // CRA takes line 101 in whole dollars. Adding zero turns a rounded -0 into 0.
  const line101 = Math.round(totals.salesCents / 100) * 100 + 0;
  const line105 = totals.collectedCents;
  const line108 = totals.itcCents;
  return [
    { line: "101", label: "Sales and other revenue (whole dollars, before GST/HST)", cents: line101 },
    { line: "103", label: "GST/HST collected or collectible", cents: totals.collectedCents },
    { line: "104", label: "Adjustments to GST/HST collected", cents: 0 },
    { line: "105", label: "Total GST/HST and adjustments (103 + 104)", cents: line105 },
    { line: "106", label: "Input tax credits (ITCs)", cents: totals.itcCents },
    { line: "107", label: "Adjustments to ITCs", cents: 0 },
    { line: "108", label: "Total ITCs and adjustments (106 + 107)", cents: line108 },
    { line: "109", label: "Net tax (105 minus 108)", cents: line105 - line108 },
  ];
}

export interface HstReport {
  period: Quarter;
  filedOn: string | null;
  lines: ReturnLine[];
  /** Entries dated before this quarter that this return picks up. */
  lateEntryCount: number;
  /** Why the quarter cannot be marked as filed right now, or null when it can. */
  blocker: string | null;
}
