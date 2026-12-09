// Standalone NUANS name search report (official, fileable; run by Korporex). Customers fill a table of
// one or more proposed corporate names (with the distinctive element and
// target jurisdiction) and pay a flat order fee — every name in the list is
// searched and consolidated into a single emailed PDF.
//
// Pricing is recomputed server-side from `NUANS_REPORT.price` in
// /api/nuans-report — never trust totals sent from the client.

import { z } from "zod";
import { addressSchema, billingSchema, contactSchema } from "./amendmentSchemas";
import { CA_TAX_RATES, getTaxRate, isCanadaCountry } from "./pricing";

export { addressSchema, billingSchema };

// Jurisdictions a NUANS report can be weighted for. "Federal"
// covers CBCA names. The other entries are provincial / territorial registries
// that also reference the federal NUANS database during name approval.
// (Korporex deliberately omits the "Federal — with Pre-Approval" variant
// surfaced by some third-party portals; Korporex always runs the standard
// NUANS report.)
export const NUANS_JURISDICTIONS = [
  { value: "federal", label: "Federal" },
  { value: "alberta", label: "Alberta" },
  { value: "british_columbia", label: "British Columbia" },
  { value: "manitoba", label: "Manitoba" },
  { value: "new_brunswick", label: "New Brunswick" },
  { value: "newfoundland_labrador", label: "Newfoundland and Labrador" },
  { value: "nova_scotia", label: "Nova Scotia" },
  { value: "northwest_territories", label: "Northwest Territories" },
  { value: "nunavut", label: "Nunavut" },
  { value: "ontario", label: "Ontario" },
  { value: "prince_edward_island", label: "Prince Edward Island" },
  { value: "saskatchewan", label: "Saskatchewan" },
  { value: "yukon", label: "Yukon" },
] as const;

export type NuansJurisdiction = (typeof NUANS_JURISDICTIONS)[number]["value"];

const jurisdictionValues = NUANS_JURISDICTIONS.map((j) => j.value) as [
  NuansJurisdiction,
  ...NuansJurisdiction[],
];

export const nuansJurisdictionSchema = z.enum(jurisdictionValues, {
  message: "Select a jurisdiction",
});

export function getJurisdictionLabel(value: string): string {
  return NUANS_JURISDICTIONS.find((j) => j.value === value)?.label ?? value;
}

// NUANS sells two report types. A "Reservation" report reserves the proposed
// name and is the one a registry accepts with a filing. For British Columbia,
// Manitoba and Saskatchewan NUANS offers only an "Inquiry" report: the same
// search of similar names, with no reservation. Those provinces reserve names
// through their own registries, so an order for one of them must never be
// described or fulfilled as a name reservation.
// (Confirmed by the owner from the NUANS member portal, 2026-12-09.)
export const NUANS_INQUIRY_ONLY: readonly NuansJurisdiction[] = [
  "british_columbia",
  "manitoba",
  "saskatchewan",
];

export function isInquiryOnly(value: string): boolean {
  return (NUANS_INQUIRY_ONLY as readonly string[]).includes(value);
}

/** Jurisdiction label for staff-facing text (intake email, Stripe metadata,
 *  business-account order lines). Flags inquiry rows so nobody orders a
 *  reservation that does not exist. */
export function getJurisdictionOrderLabel(value: string): string {
  const label = getJurisdictionLabel(value);
  return isInquiryOnly(value) ? `${label}, inquiry report (no reservation)` : label;
}

// ── Single search row ───────────────────────────────────────────────────────
//
// `proposedName` is the name as it would appear on the certificate of
// incorporation (for Ontario filings, include the legal ending; for federal
// filings, leave it off). `distinctiveTerm` is the unique element NUANS
// compares against the database — typically the first word(s) before any
// descriptive element. Examples:
//   "Maple Ridge Logistics Inc." → distinctive: "Maple Ridge"
//   "BlueArc Studio Ltd."        → distinctive: "BlueArc"
//
// The drafter uses the distinctive term as the primary input to the NUANS
// search; the full proposed name is recorded so the eventual incorporation
// filing matches what was searched.

export const nuansSearchRowSchema = z.object({
  proposedName: z
    .string()
    .trim()
    .min(2, "Required")
    .max(200, "Name too long"),
  distinctiveTerm: z
    .string()
    .trim()
    .min(2, "Required")
    .max(120, "Term too long"),
  jurisdiction: nuansJurisdictionSchema,
});

export type NuansSearchRow = z.infer<typeof nuansSearchRowSchema>;

// ── Full submission ─────────────────────────────────────────────────────────

export const nuansReportRequestSchema = z
  .object({
    rows: z
      .array(nuansSearchRowSchema)
      .min(1, "Add at least one proposed name")
      .max(10, "Maximum 10 names per order"),
    contact: contactSchema,
  })
  .merge(billingSchema);

export type NuansReportRequest = z.infer<typeof nuansReportRequestSchema>;

// ── Service constants ───────────────────────────────────────────────────────

export const NUANS_REPORT = {
  slug: "nuans-report" as const,
  label: "NUANS Report",
  longLabel: "NUANS Name Search Report",
  path: "/nuans",
  /** Base fee covering the first proposed name in the order. */
  basePrice: 39.99,
  /** Surcharge for every proposed name beyond the first. Each name in the
   *  table is a separate NUANS search; the extras cover the additional
   *  pass-through cost from the search house. */
  additionalPrice: 39.99,
  tagline:
    "Official NUANS report for one or more proposed Canadian corporation names, weighted for your filing jurisdiction.",
};

export type NuansReportMeta = typeof NUANS_REPORT;

/** Pre-tax subtotal for a NUANS report order with `rowCount` proposed names. */
export function nuansSubtotal(rowCount: number): number {
  const safeCount = Math.max(1, rowCount);
  return NUANS_REPORT.basePrice + NUANS_REPORT.additionalPrice * (safeCount - 1);
}

// NUANS orders always carry tax. Canadian billing addresses use their
// province's rate; any billing address outside Canada is charged Ontario HST
// (13%) rather than being zero-rated.
export const NUANS_FOREIGN_TAX_REGION = "ON";

export function nuansTax(country: string, region: string): { rate: number; region: string } {
  if (isCanadaCountry(country)) return { rate: getTaxRate(country, region), region };
  return { rate: CA_TAX_RATES[NUANS_FOREIGN_TAX_REGION], region: NUANS_FOREIGN_TAX_REGION };
}
