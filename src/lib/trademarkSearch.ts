// Standalone trademark search report (run by Korporex against the Canadian
// trademarks database through our Nuans membership). Customers fill a table of
// one or more marks to search and pay a flat fee per mark — every mark is
// searched and consolidated into a single emailed PDF.
//
// Pricing is recomputed server-side from `TRADEMARK_SEARCH.basePrice` in
// /api/trademark-search — never trust totals sent from the client.
//
// Deliberately NOT offered here: a registrability opinion, a likelihood-of-
// confusion assessment, or filing a trademark application. Those are regulated
// trademark agent work under the College of Patent Agents and Trademark Agents
// Act. Korporex sells the search document only; the disclaimer on the order
// form and the confirmation page says so in those terms.

import { z } from "zod";
import { addressSchema, billingSchema, contactSchema } from "./amendmentSchemas";
import { CA_TAX_RATES, getTaxRate, isCanadaCountry } from "./pricing";

export { addressSchema, billingSchema };

// ── Report type ─────────────────────────────────────────────────────────────
//
// These are the two trademark products the Nuans member portal actually
// offers, named and described exactly as they appear there so what a customer
// buys matches what the operator can order. Do not invent a third.
//
//   • "trademark_80"      → Trademark (80-citations). Trademarks only, but
//                           deep: the 80 closest marks.
//   • "trademark_company" → Trademark and Company Name Inquiry
//                           (4-pg TM / 2-pg Co. Nm). A shorter trademark
//                           section plus two pages of corporate and business
//                           names, for a name that will be both a brand and a
//                           corporate name.
//
// The 80-citation report is the deeper of the two and is priced above the
// combined one, matching how the market tiers them.

export const TRADEMARK_REPORT_TYPES = [
  {
    value: "trademark_company",
    label: "Trademark and Company Name Inquiry",
    detail: "4-page trademark section + 2-page corporate and business names",
  },
  {
    value: "trademark_80",
    label: "Trademark (80 citations)",
    detail: "The 80 closest registered and pending trademarks",
  },
] as const;

export type TrademarkReportType = (typeof TRADEMARK_REPORT_TYPES)[number]["value"];

const reportTypeValues = TRADEMARK_REPORT_TYPES.map((s) => s.value) as [
  TrademarkReportType,
  ...TrademarkReportType[],
];

export const trademarkReportTypeSchema = z.enum(reportTypeValues, {
  message: "Select a report type",
});

export function getReportTypeLabel(value: string): string {
  return TRADEMARK_REPORT_TYPES.find((s) => s.value === value)?.label ?? value;
}

// ── Single search row ───────────────────────────────────────────────────────
//
// Both portal report types take the same two inputs as a NUANS name report:
// the proposed corporate name, and its distinctive term. `proposedName` is the
// name as the customer intends to use or file it; `distinctiveTerm` is the
// unique element the database compares against, and is optional because the
// portal does not require it (the operator derives it when it is left blank).

export const trademarkSearchRowSchema = z.object({
  proposedName: z.string().trim().min(2, "Required").max(200, "Name too long"),
  distinctiveTerm: z.string().trim().max(120, "Term too long").optional().or(z.literal("")),
  reportType: trademarkReportTypeSchema,
});

export type TrademarkSearchRow = z.infer<typeof trademarkSearchRowSchema>;

// ── Full submission ─────────────────────────────────────────────────────────

export const trademarkSearchRequestSchema = z
  .object({
    rows: z
      .array(trademarkSearchRowSchema)
      .min(1, "Add at least one name")
      .max(10, "Maximum 10 names per order"),
    contact: contactSchema,
  })
  .merge(billingSchema);

export type TrademarkSearchRequest = z.infer<typeof trademarkSearchRequestSchema>;

// ── Service constants ───────────────────────────────────────────────────────

export const TRADEMARK_SEARCH = {
  slug: "trademark-search" as const,
  label: "Trademark Search",
  longLabel: "Canadian Trademark Search Report",
  path: "/trademark-search",
  /** Fee per name for the Trademark and Company Name Inquiry (6 pages).
   *  This is the entry product and the price the page advertises. */
  basePrice: 49,
  /** Fee per name for the deeper Trademark (80 citations) report. Priced
   *  above the combined report because it is the thorough one, matching how
   *  competitors tier the two (CorpCentre: ~6-page $49, long-form $99). */
  deepPrice: 79,
  tagline:
    "Canadian trademark search report for one or more proposed names, showing the closest registered and pending marks.",
};

export type TrademarkSearchMeta = typeof TRADEMARK_SEARCH;

/** Price for a single row, which depends on the report type the customer chose. */
export function rowPrice(reportType: TrademarkReportType): number {
  return reportType === "trademark_80" ? TRADEMARK_SEARCH.deepPrice : TRADEMARK_SEARCH.basePrice;
}

/** Pre-tax subtotal for an order, summed across each row's own report price. */
export function trademarkSubtotal(rows: Array<{ reportType: TrademarkReportType }>): number {
  if (rows.length === 0) return TRADEMARK_SEARCH.basePrice;
  return rows.reduce((sum, r) => sum + rowPrice(r.reportType), 0);
}

// Trademark orders always carry tax. Canadian billing addresses use their
// province's rate; any billing address outside Canada is charged Ontario HST
// (13%) rather than being zero-rated. Mirrors the NUANS report's treatment.
export const TRADEMARK_FOREIGN_TAX_REGION = "ON";

export function trademarkTax(country: string, region: string): { rate: number; region: string } {
  if (isCanadaCountry(country)) return { rate: getTaxRate(country, region), region };
  return { rate: CA_TAX_RATES[TRADEMARK_FOREIGN_TAX_REGION], region: TRADEMARK_FOREIGN_TAX_REGION };
}
