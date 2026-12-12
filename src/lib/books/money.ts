import { InputError } from "./errors";

/**
 * Amounts are whole cents everywhere inside the books, so sums never pick up
 * floating-point drift. Dollars exist only at the edges (forms and Excel).
 */
export function toCents(input: string): number {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new InputError(`"${input}" is not a valid dollar amount`);
  }
  const [dollars = "0", fraction = ""] = cleaned.split(".");
  return Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
}

export function toDollars(cents: number): number {
  return cents / 100;
}
