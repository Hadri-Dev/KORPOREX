import ExcelJS from "exceljs";
import { toDollars } from "./money";
import { stripeTotals, type DaySpan, type StripePreviewItem } from "./stripeImport";
import { startSheet } from "./yearEnd";

// The list shown under "Check Stripe" as an Excel file: what Stripe holds for
// the period, whether or not each item has been saved to the books yet.

export async function buildStripeWorkbook(span: DaySpan, items: StripePreviewItem[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const period = `Stripe, ${span.from} to ${span.to}`;
  const totals = stripeTotals(items);
  const yesNo = (value: boolean) => (value ? "Yes" : "No");

  const sales = startSheet(workbook, "Sales and refunds", `${period}: payments and refunds`, [
    { header: "Date", width: 12 },
    { header: "Type", width: 10 },
    { header: "Customer", width: 32 },
    { header: "What", width: 40 },
    { header: "Province", width: 10 },
    { header: "Before tax", width: 14, money: true },
    { header: "GST/HST", width: 12, money: true },
    { header: "QST", width: 12, money: true },
    { header: "Total", width: 14, money: true },
    { header: "Stripe fee", width: 12, money: true },
    { header: "In the books", width: 13 },
    { header: "Note", width: 46 },
    { header: "Stripe reference", width: 34 },
  ]);
  for (const { item, inBooks } of items) {
    if (item.type === "payout") continue;
    const sign = item.type === "refund" ? -1 : 1;
    sales.addRow([
      item.date,
      item.type === "refund" ? "Refund" : "Sale",
      item.customer,
      item.label,
      item.province,
      toDollars(sign * item.subtotalCents),
      toDollars(sign * item.gstHstCents),
      toDollars(sign * item.qstCents),
      toDollars(sign * item.totalCents),
      toDollars(item.feeCents),
      yesNo(inBooks),
      item.certain ? "" : "Stripe has no record of the tax; Ontario HST assumed",
      item.reference.replace(/^stripe:/, ""),
    ]);
  }
  sales.addRow([]);
  sales.addRow([
    "Total",
    "",
    "",
    "",
    "",
    toDollars(totals.netBeforeTaxCents),
    toDollars(totals.gstHstCents),
    toDollars(totals.qstCents),
    toDollars(totals.paidCents - totals.refundedCents),
    toDollars(totals.feeCents),
  ]).font = { bold: true };

  const payouts = startSheet(workbook, "Payouts", `${period}: paid out to the RBC account`, [
    { header: "Date", width: 12 },
    { header: "Amount", width: 14, money: true },
    { header: "In the books", width: 13 },
    { header: "Stripe reference", width: 34 },
  ]);
  for (const { item, inBooks } of items) {
    if (item.type !== "payout") continue;
    payouts.addRow([item.date, toDollars(item.amountCents), yesNo(inBooks), item.reference.replace(/^stripe:/, "")]);
  }
  payouts.addRow([]);
  payouts.addRow(["Total", toDollars(totals.paidOutCents)]).font = { bold: true };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
