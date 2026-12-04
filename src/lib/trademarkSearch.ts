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

// ── Search scope ────────────────────────────────────────────────────────────
//
// Two distinct products off the same database, both $12 at cost:
//   • "trademark"  → Trademark report: registered + pending Canadian marks.
//   • "combined"   → Trademark and company name inquiry: marks PLUS corporate
//                    and business names, for customers clearing a brand that
//                    will also become a corporate name.
// The combined scope is two searches, so it carries the two-report price.

export const TRADEMARK_SCOPES = [
  { value: "trademark", label: "Trademarks only" },
  { value: "combined", label: "Trademarks + corporate and business names" },
] as const;

export type TrademarkScope = (typeof TRADEMARK_SCOPES)[number]["value"];

const scopeValues = TRADEMARK_SCOPES.map((s) => s.value) as [TrademarkScope, ...TrademarkScope[]];

export const trademarkScopeSchema = z.enum(scopeValues, { message: "Select a search scope" });

export function getScopeLabel(value: string): string {
  return TRADEMARK_SCOPES.find((s) => s.value === value)?.label ?? value;
}

// ── Single search row ───────────────────────────────────────────────────────
//
// `mark` is the word mark exactly as the customer intends to use it — the
// brand name, not a corporate name with a legal ending. `goodsServices` is
// optional free text describing what the mark will be used for; it does not
// narrow the database search (the report returns the closest matches across
// all classes) but it tells the reader which citations matter, so the operator
// includes it on the cover page.

export const trademarkSearchRowSchema = z.object({
  mark: z.string().trim().min(2, "Required").max(200, "Mark too long"),
  goodsServices: z.string().trim().max(300, "Too long").optional().or(z.literal("")),
  scope: trademarkScopeSchema,
});

export type TrademarkSearchRow = z.infer<typeof trademarkSearchRowSchema>;

// ── Full submission ─────────────────────────────────────────────────────────

export const trademarkSearchRequestSchema = z
  .object({
    rows: z
      .array(trademarkSearchRowSchema)
      .min(1, "Add at least one mark")
      .max(10, "Maximum 10 marks per order"),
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
  /** Fee per mark searched against the trademarks database alone. */
  basePrice: 49,
  /** Fee per mark when the search also covers corporate and business names.
   *  That scope is two searches at cost, so it is priced as such. */
  combinedPrice: 79,
  tagline:
    "Canadian trademark search report for one or more brand names, showing the closest registered and pending marks.",
};

export type TrademarkSearchMeta = typeof TRADEMARK_SEARCH;

/** Price for a single row, which depends on the scope the customer chose. */
export function rowPrice(scope: TrademarkScope): number {
  return scope === "combined" ? TRADEMARK_SEARCH.combinedPrice : TRADEMARK_SEARCH.basePrice;
}

/** Pre-tax subtotal for an order, summed across each row's own scope price. */
export function trademarkSubtotal(rows: Array<{ scope: TrademarkScope }>): number {
  if (rows.length === 0) return TRADEMARK_SEARCH.basePrice;
  return rows.reduce((sum, r) => sum + rowPrice(r.scope), 0);
}

// Trademark orders always carry tax. Canadian billing addresses use their
// province's rate; any billing address outside Canada is charged Ontario HST
// (13%) rather than being zero-rated. Mirrors the NUANS report's treatment.
export const TRADEMARK_FOREIGN_TAX_REGION = "ON";

export function trademarkTax(country: string, region: string): { rate: number; region: string } {
  if (isCanadaCountry(country)) return { rate: getTaxRate(country, region), region };
  return { rate: CA_TAX_RATES[TRADEMARK_FOREIGN_TAX_REGION], region: TRADEMARK_FOREIGN_TAX_REGION };
}
