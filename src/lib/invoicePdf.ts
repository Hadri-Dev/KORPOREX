import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { COMPANY } from "./company";
import type { Invoice } from "./invoice";

// Draws an invoice as a one-page letter-size PDF in Korporex's colours. The
// logo is drawn, not embedded, from the same shapes as public/logo/logo-full.svg.

const GREEN = rgb(0x1b / 255, 0x43 / 255, 0x32 / 255);
const GOLD = rgb(0xc5 / 255, 0xa3 / 255, 0x5a / 255);
const CREAM = rgb(0xf5 / 255, 0xf4 / 255, 0xf0 / 255);
const INK = rgb(0.13, 0.13, 0.13);
const GREY = rgb(0.42, 0.42, 0.42);
const RULE = rgb(0.86, 0.85, 0.82);
const WHITE = rgb(1, 1, 1);

const PAGE = { width: 612, height: 792 };
const MARGIN = 54;
const RIGHT = PAGE.width - MARGIN;
const AMOUNT_WIDTH = 90;
const QUANTITY_RIGHT = RIGHT - AMOUNT_WIDTH - 14;
const DESCRIPTION_WIDTH = QUANTITY_RIGHT - 50 - MARGIN - 12;

const MONEY = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const money = (cents: number) => MONEY.format(cents / 100);
const LONG_DATE = new Intl.DateTimeFormat("en-CA", { dateStyle: "long", timeZone: "UTC" });
const longDate = (isoDate: string) => LONG_DATE.format(new Date(`${isoDate}T00:00:00Z`));

/** The built-in PDF fonts cover Western European letters only; anything else prints as "?" instead of failing. */
function printable(font: PDFFont, text: string): string {
  const known = new Set(font.getCharacterSet());
  return [...text.normalize("NFC")].map((letter) => (known.has(letter.codePointAt(0)!) ? letter : "?")).join("");
}

function wrap(font: PDFFont, size: number, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of printable(font, text).split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(longer, size) > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface Pen {
  page: PDFPage;
  regular: PDFFont;
  bold: PDFFont;
  serif: PDFFont;
}

function text(pen: Pen, value: string, x: number, y: number, options: { font?: PDFFont; size?: number; color?: typeof INK; right?: boolean; spacing?: number } = {}) {
  const font = options.font ?? pen.regular;
  const size = options.size ?? 10;
  const clean = printable(font, value);
  const width = font.widthOfTextAtSize(clean, size) + (options.spacing ?? 0) * Math.max(clean.length - 1, 0);
  pen.page.drawText(clean, { x: options.right ? x - width : x, y, size, font, color: options.color ?? INK });
}

function logo(pen: Pen, top: number) {
  const side = 44;
  pen.page.drawRectangle({ x: MARGIN, y: top - side, width: side, height: side, color: GREEN });
  const letterWidth = pen.serif.widthOfTextAtSize("K", 30);
  text(pen, "K", MARGIN + (side - letterWidth) / 2, top - side + 12, { font: pen.serif, size: 30, color: GOLD });
  // Letter-spaced like the logo: each letter is placed by hand.
  let x = MARGIN + side + 12;
  for (const letter of "KORPOREX") {
    text(pen, letter, x, top - side + 15, { font: pen.serif, size: 19, color: GREEN });
    x += pen.serif.widthOfTextAtSize(letter, 19) + 2.2;
  }
}

function block(pen: Pen, heading: string, lines: { value: string; bold?: boolean }[], x: number, top: number): number {
  text(pen, heading.toUpperCase(), x, top, { font: pen.bold, size: 8, color: GOLD });
  let y = top - 16;
  for (const line of lines) {
    for (const piece of wrap(line.bold ? pen.bold : pen.regular, 10, line.value, 235)) {
      text(pen, piece, x, y, { font: line.bold ? pen.bold : pen.regular });
      y -= 14;
    }
  }
  return y;
}

export async function buildInvoicePdf(invoice: Invoice): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${invoice.number}`);
  pdf.setAuthor(COMPANY.legalName);
  const pen: Pen = {
    page: pdf.addPage([PAGE.width, PAGE.height]),
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    serif: await pdf.embedFont(StandardFonts.TimesRomanBold),
  };
  const { page } = pen;

  // Heading: logo on the left, the word and the invoice's own facts on the right.
  const top = PAGE.height - MARGIN;
  logo(pen, top);
  text(pen, "INVOICE", RIGHT, top - 24, { font: pen.serif, size: 28, color: GREEN, right: true });
  text(pen, `No. ${invoice.number}`, RIGHT, top - 42, { size: 10, color: GREY, right: true });
  text(pen, longDate(invoice.date), RIGHT, top - 56, { size: 10, color: GREY, right: true });
  page.drawRectangle({ x: MARGIN, y: top - 74, width: RIGHT - MARGIN, height: 2, color: GOLD });

  // Who it is from and who it is for.
  const partiesTop = top - 100;
  const fromEnd = block(
    pen,
    "From",
    [
      { value: COMPANY.legalName, bold: true },
      ...COMPANY.addressLines.map((value) => ({ value })),
      { value: COMPANY.email },
      { value: `GST/HST No. ${COMPANY.gstHstNumber}` },
    ],
    MARGIN,
    partiesTop,
  );
  const toEnd = block(
    pen,
    "Bill to",
    [
      { value: invoice.billTo.name, bold: true },
      ...invoice.billTo.addressLines.map((value) => ({ value })),
      ...(invoice.billTo.email ? [{ value: invoice.billTo.email }] : []),
    ],
    MARGIN + 270,
    partiesTop,
  );

  // The lines.
  let y = Math.min(fromEnd, toEnd) - 18;
  page.drawRectangle({ x: MARGIN, y: y - 8, width: RIGHT - MARGIN, height: 24, color: GREEN });
  text(pen, "DESCRIPTION", MARGIN + 12, y, { font: pen.bold, size: 8, color: WHITE });
  text(pen, "QTY", QUANTITY_RIGHT, y, { font: pen.bold, size: 8, color: WHITE, right: true });
  text(pen, "AMOUNT", RIGHT - 12, y, { font: pen.bold, size: 8, color: WHITE, right: true });
  y -= 30;
  for (const line of invoice.lines) {
    const pieces = wrap(pen.regular, 10, line.description, DESCRIPTION_WIDTH);
    text(pen, String(line.quantity), QUANTITY_RIGHT, y, { right: true });
    text(pen, money(line.amountCents), RIGHT - 12, y, { right: true });
    for (const piece of pieces) {
      text(pen, piece, MARGIN + 12, y);
      y -= 14;
    }
    y -= 4;
    page.drawRectangle({ x: MARGIN, y: y + 6, width: RIGHT - MARGIN, height: 0.6, color: RULE });
    y -= 12;
  }

  // The totals, in a column under the amounts.
  const labelX = RIGHT - 250;
  const total = (label: string, cents: number, options: { font?: PDFFont; size?: number; color?: typeof INK } = {}) => {
    text(pen, label, labelX, y, options);
    text(pen, money(cents), RIGHT - 12, y, { ...options, right: true });
    y -= 18;
  };
  y -= 2;
  total("Subtotal", invoice.subtotalCents, { color: GREY });
  for (const tax of invoice.taxes) total(tax.label, tax.amountCents, { color: GREY });
  if (invoice.taxes.length === 0) total("GST/HST", 0, { color: GREY });
  y -= 12;
  page.drawRectangle({ x: labelX - 12, y: y - 10, width: RIGHT - labelX + 12, height: 30, color: CREAM });
  page.drawRectangle({ x: labelX - 12, y: y - 10, width: 3, height: 30, color: GOLD });
  total("Total (CAD)", invoice.totalCents, { font: pen.bold, size: 12, color: GREEN });
  y -= 14;
  total("Paid by card", -invoice.totalCents, { color: GREY });
  total("Balance due", 0, { font: pen.bold });

  text(pen, `Paid in full on ${longDate(invoice.date)}. Thank you for your business.`, MARGIN, y - 14, { size: 10, color: GREEN, font: pen.bold });

  // Footer.
  page.drawRectangle({ x: MARGIN, y: MARGIN + 18, width: RIGHT - MARGIN, height: 0.6, color: RULE });
  text(pen, `${COMPANY.legalName}  |  ${COMPANY.website}  |  ${COMPANY.email}`, MARGIN, MARGIN + 4, { size: 8, color: GREY });
  text(pen, "All amounts are in Canadian dollars.", RIGHT, MARGIN + 4, { size: 8, color: GREY, right: true });

  return pdf.save();
}
