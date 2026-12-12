import { InputError } from "./errors";

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function requireIsoDate(value: string): string {
  if (!isIsoDate(value)) throw new InputError(`"${value}" is not a valid date`);
  return value;
}

/** The fiscal year is the calendar year (year end December 31). */
export function yearRange(year: number): { start: string; end: string } {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}
