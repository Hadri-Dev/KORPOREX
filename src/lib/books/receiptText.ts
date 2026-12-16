// Reads the few facts an expense needs out of the text of a receipt: the date,
// who was paid, the total and the GST/HST. Pure: the text comes from the PDF's
// own text or from reading a scan or photo (receiptReader.ts). Everything here
// is a best guess shown in the form for the owner to check, never saved by itself.

export interface ReceiptFacts {
  date: string | null;
  vendor: string | null;
  totalCents: number | null;
  /** GST/HST only. Other taxes (PST, QST, foreign sales tax) cannot be claimed and are not read. */
  taxCents: number | null;
  /** A currency other than Canadian dollars named on the receipt; the amounts are then not usable as they are. */
  foreignCurrency: string | null;
}

/** A piece of text far to the right of the one before it on the same printed line (a second column). */
export const COLUMN_GAP = "\t";

const MONEY = /(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![\d%])(?!\s?%)/g;

function amountsIn(line: string): number[] {
  return [...line.matchAll(MONEY)].map((match) => Number(match[1]!.replace(/,/g, "")) * 100 + Number(match[2]));
}

// Most specific first: a line that says what was actually paid beats a bare "Total".
const TOTAL_LABELS = [
  /grand total|total paid|amount paid|total charged|charge amount|amount charged|invoice total|total amount|order total|total due/i,
  /(?<!sub)(?<!sub[\s-])\btotal\b(?!\s+(tax|hst|gst|savings|discount))/i,
  /amount due|balance due|payment amount/i,
];

function labelledAmount(lines: string[], label: RegExp): number | null {
  let found: number | null = null;
  lines.forEach((line, index) => {
    if (!label.test(line)) return;
    // "Total" on one line and the figure on the next is common in two-column layouts.
    const amounts = amountsIn(line).length > 0 ? amountsIn(line) : amountsIn(lines[index + 1] ?? "");
    const last = amounts.at(-1);
    if (last !== undefined) found = last;
  });
  return found;
}

function readTotal(lines: string[]): number | null {
  for (const label of TOTAL_LABELS) {
    const amount = labelledAmount(lines, label);
    if (amount !== null) return amount;
  }
  const all = lines.flatMap(amountsIn);
  return all.length > 0 ? Math.max(...all) : null;
}

function readTax(lines: string[], totalCents: number | null): number | null {
  const firstOn = (label: RegExp) => {
    const line = lines.find((candidate) => label.test(candidate) && amountsIn(candidate).length > 0);
    return line ? { line, cents: amountsIn(line).at(-1)! } : null;
  };
  const hst = firstOn(/\b(HST|TVH)\b/i);
  const gst = firstOn(/\b(GST|TPS)\b/i);
  // "GST/HST 13.00" is one line and one tax; separate GST and HST lines add up.
  const cents = hst && gst && hst.line !== gst.line ? hst.cents + gst.cents : (hst ?? gst)?.cents;
  if (cents === undefined) return null;
  return totalCents !== null && cents >= totalCents ? null : cents;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAME = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const DATE_SHAPES: { shape: RegExp; read: (match: RegExpMatchArray) => [number, number, number] }[] = [
  { shape: /\b(\d{4})-(\d{2})-(\d{2})\b/i, read: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  {
    shape: new RegExp(`\\b(\\d{1,2})\\s+${MONTH_NAME},?\\s+(\\d{4})\\b`, "i"),
    read: (m) => [Number(m[3]), MONTHS.indexOf(m[2]!.toLowerCase()) + 1, Number(m[1])],
  },
  {
    shape: new RegExp(`\\b${MONTH_NAME}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "i"),
    read: (m) => [Number(m[3]), MONTHS.indexOf(m[1]!.toLowerCase()) + 1, Number(m[2])],
  },
  {
    // Month first, the usual way on North American receipts, unless that cannot be a month.
    shape: /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/,
    read: (m) => (Number(m[1]) > 12 ? [Number(m[3]), Number(m[2]), Number(m[1])] : [Number(m[3]), Number(m[1]), Number(m[2])]),
  },
];

function dateIn(line: string, today: string): string | null {
  for (const { shape, read } of DATE_SHAPES) {
    const match = line.match(shape);
    if (!match) continue;
    const [year, month, day] = read(match);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) continue;
    const iso = date.toISOString().slice(0, 10);
    // A receipt is for something already bought; a later date is a due date or a misread.
    if (iso <= today && year >= Number(today.slice(0, 4)) - 6) return iso;
  }
  return null;
}

function readDate(lines: string[], today: string): string | null {
  const labelled = lines.filter((line) => /\bdate\b|paid on|issued/i.test(line));
  for (const line of [...labelled, ...lines]) {
    const date = dateIn(line, today);
    if (date) return date;
  }
  return null;
}

const COMPANY_ENDING = /\b(inc|ltd|llc|corp|corporation|limited|pty ltd|lt[ée]e|gmbh|co)\b\.?/i;
const NOT_A_NAME = /^(tax\s+)?(receipt|invoice|statement|date|page|order|transaction|bill(ed)? to|sold to|ship to|to|from|customer|thank)\b/i;
const FILE_NAME_NOISE = new Set(["scanned", "receipt", "invoice", "copy", "final", "korporex", "site", "page", "file", "document"]);

function tidyName(segment: string): string {
  const ending = segment.match(COMPANY_ENDING);
  const name = ending?.index !== undefined ? segment.slice(0, ending.index + ending[0].length) : segment;
  return name.replace(/[\s,:;|-]+$/, "").slice(0, 80);
}

function readVendor(lines: string[], fileName: string): string | null {
  const segments = lines
    .flatMap((line) => line.split(COLUMN_GAP))
    .map((segment) => segment.trim())
    .filter((segment) => /[a-z]{3}/i.test(segment) && !/@|www\.|https?:/i.test(segment) && !/korporex/i.test(segment));

  // The owner tends to name the file after the supplier ("namecheap_hosting.pdf").
  // Only whole words made of letters: "IV000111.pdf" is an invoice number, not a name.
  const words = fileName
    .replace(/\.[a-z0-9]+$/i, "")
    .split(/[^a-z0-9]+/i)
    .filter((word) => /^[a-z]{4,}$/i.test(word));
  for (const word of words) {
    if (FILE_NAME_NOISE.has(word.toLowerCase())) continue;
    const segment = segments.find((candidate) => candidate.toLowerCase().includes(word.toLowerCase()) && !NOT_A_NAME.test(candidate));
    if (segment) return tidyName(segment);
  }
  const company = segments.find((segment) => COMPANY_ENDING.test(segment) && !NOT_A_NAME.test(segment));
  if (company) return tidyName(company);
  const first = segments.find((segment) => !NOT_A_NAME.test(segment) && !dateIn(segment, "9999-12-31") && amountsIn(segment).length === 0);
  return first ? tidyName(first) : null;
}

function readForeignCurrency(text: string): string | null {
  if (/\bUSD\b|US\$|U\.S\. dollars|US dollars/i.test(text)) return "USD";
  if (/\bEUR\b|€/.test(text)) return "EUR";
  if (/\bGBP\b|£/.test(text)) return "GBP";
  return null;
}

/** today: the Toronto date, so a misread date in the future is never offered. */
export function readReceiptText(lines: string[], fileName: string, today: string): ReceiptFacts {
  const flat = lines.map((line) => line.replaceAll(COLUMN_GAP, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const totalCents = readTotal(flat);
  return {
    date: readDate(flat, today),
    vendor: readVendor(lines, fileName),
    totalCents,
    taxCents: readTax(flat, totalCents),
    foreignCurrency: readForeignCurrency(flat.join("\n")),
  };
}
