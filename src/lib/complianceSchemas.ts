// Zod schemas for the recurring compliance services. Each captures the data the
// relevant government form (or, for the annual resolutions, the minute-book
// document) requires; jurisdiction is fixed for the per-jurisdiction services
// (Initial Return Ontario, both Annual Returns, both Annual Resolutions) and
// bi-jurisdictional for the Notice of Change.
//
// Statutory references (for the operator reviewing the [PENDING] intake):
//
//   initial-return-on      → Ontario Corporations Information Act s.2 — within
//                            60 days of incorporation
//   annual-return-on       → Ontario CIA s.3.1, filed via the Ontario Business
//                            Registry; annual on the incorporation anniversary
//   annual-return-federal  → CBCA s.263 (Form 22), within 60 days of the
//                            anniversary of incorporation
//   annual-resolution-on   → OBCA s.94 (annual meeting), s.104 (written
//                            resolutions in lieu), s.148 (auditor exemption)
//   annual-resolution-federal → CBCA s.133 (annual meeting), s.142 (written
//                            resolutions in lieu), s.163 (auditor dispensation)
//   notice-of-change       → Federal: Form 3 (Reg. office), Form 6 (Directors).
//                            Ontario: CIA Notice of Change. Single bundled
//                            filing covering multiple change types.
//   corporation-profile-report → Ontario Business Registry Profile Report
//                            (a search product, not a filing)

import { z } from "zod";
import {
  addressSchema,
  billingSchema,
  corporationIdSchema,
  contactSchema,
  directorOfficerChangeSchema,
  type AmendmentJurisdiction,
} from "./amendmentSchemas";
import { OFFICER_POSITIONS, type OfficerPosition } from "./officerPositions";

export { addressSchema, billingSchema };

// ── Shared person sub-schemas (current directors/officers for returns) ──────

/**
 * A current director on a return. Used by Initial Return + Annual Returns to
 * confirm the current slate of directors as of the filing date.
 */
export const currentDirectorSchema = z.object({
  firstName: z.string().trim().min(1, "Required").max(100),
  lastName: z.string().trim().min(1, "Required").max(100),
  email: z.string().trim().email("Valid email required").max(320).optional().or(z.literal("")),
  /** CBCA s.105(3) — at least 25% of federal directors must be Canadian residents. */
  canadianResident: z.boolean().optional(),
  electedDate: z.string().trim().max(20).optional().or(z.literal("")),
  address: addressSchema,
});

export type CurrentDirector = z.infer<typeof currentDirectorSchema>;

export const currentOfficerSchema = z.object({
  firstName: z.string().trim().min(1, "Required").max(100),
  lastName: z.string().trim().min(1, "Required").max(100),
  position: z.enum(OFFICER_POSITIONS as unknown as [OfficerPosition, ...OfficerPosition[]], {
    message: "Select a position",
  }),
  email: z.string().trim().email("Valid email required").max(320).optional().or(z.literal("")),
  appointedDate: z.string().trim().max(20).optional().or(z.literal("")),
  address: addressSchema,
});

export type CurrentOfficer = z.infer<typeof currentOfficerSchema>;

// ── 1. Initial Return (Ontario) ─────────────────────────────────────────────
//
// Required of all Ontario corporations within 60 days of incorporation under
// the Corporations Information Act. Captures the registered office, directors,
// and officers as of the date of incorporation (or any subsequent changes that
// have happened before this filing).

export const initialReturnOntarioSchema = z
  .object({
    corporation: corporationIdSchema,
    incorporationDate: z.string().trim().min(8, "Required").max(20),
    registeredOffice: addressSchema,
    mailingAddressDifferent: z.boolean(),
    mailingAddress: addressSchema.optional(),
    directors: z
      .array(currentDirectorSchema)
      .min(1, "At least one director is required")
      .max(20),
    officers: z
      .array(currentOfficerSchema)
      .min(1, "At least one officer is required")
      .max(20),
    naicsCode: z.string().trim().min(4, "Required").max(10),
    principalActivity: z
      .string()
      .trim()
      .min(10, "Please describe the principal activity (min 10 characters)")
      .max(2000),
    contact: contactSchema,
  })
  .merge(billingSchema)
  .superRefine((data, ctx) => {
    if (data.mailingAddressDifferent && !data.mailingAddress) {
      ctx.addIssue({
        path: ["mailingAddress"],
        code: z.ZodIssueCode.custom,
        message: "Mailing address required",
      });
    }
    if (data.corporation.jurisdiction !== "ontario") {
      ctx.addIssue({
        path: ["corporation", "jurisdiction"],
        code: z.ZodIssueCode.custom,
        message: "Initial Return is an Ontario filing",
      });
    }
  });

export type InitialReturnOntarioSubmission = z.infer<typeof initialReturnOntarioSchema>;

// ── 2. Annual Return — Ontario ──────────────────────────────────────────────
//
// Filed annually via the Ontario Business Registry. Confirms whether the
// corporation's information remains current; if anything has changed since
// the last filing, the updated information is captured inline.

export const annualReturnOntarioSchema = z
  .object({
    corporation: corporationIdSchema,
    /** Ontario Company Key: authorizes online filing with the Ontario Business Registry. */
    companyKey: z.string().trim().min(4, "Required").max(40),
    fiscalYearEnd: z.string().trim().min(8, "Required").max(20),
    anniversaryDate: z.string().trim().min(8, "Required").max(20),
    /** Did anything change since the prior return? */
    informationCurrent: z.boolean(),
    /** Updated registered office — required when informationCurrent === false and the office changed. */
    registeredOfficeChanged: z.boolean(),
    newRegisteredOffice: addressSchema.optional(),
    directorsChanged: z.boolean(),
    /** Current slate of directors — required when directorsChanged === true. */
    directors: z.array(currentDirectorSchema).max(20).optional(),
    officersChanged: z.boolean(),
    officers: z.array(currentOfficerSchema).max(20).optional(),
    naicsCode: z.string().trim().max(10).optional().or(z.literal("")),
    principalActivity: z.string().trim().max(2000).optional().or(z.literal("")),
    contact: contactSchema,
  })
  .merge(billingSchema)
  .superRefine((data, ctx) => {
    if (data.corporation.jurisdiction !== "ontario") {
      ctx.addIssue({
        path: ["corporation", "jurisdiction"],
        code: z.ZodIssueCode.custom,
        message: "Annual Return (Ontario) is an Ontario filing",
      });
    }
    if (data.registeredOfficeChanged && !data.newRegisteredOffice) {
      ctx.addIssue({
        path: ["newRegisteredOffice"],
        code: z.ZodIssueCode.custom,
        message: "New registered office required when changed",
      });
    }
    if (data.directorsChanged && (!data.directors || data.directors.length === 0)) {
      ctx.addIssue({
        path: ["directors"],
        code: z.ZodIssueCode.custom,
        message: "Provide the current slate of directors",
      });
    }
    if (data.officersChanged && (!data.officers || data.officers.length === 0)) {
      ctx.addIssue({
        path: ["officers"],
        code: z.ZodIssueCode.custom,
        message: "Provide the current slate of officers",
      });
    }
  });

export type AnnualReturnOntarioSubmission = z.infer<typeof annualReturnOntarioSchema>;

// ── 3. Annual Return — Federal (CBCA Form 22) ───────────────────────────────
//
// Filed with Corporations Canada under CBCA s.263 within 60 days of the
// anniversary of incorporation. Confirms distributing/non-distributing status,
// the number of shareholders, that the financial year-end date is current,
// and that director/officer/address info remains current (with updates if not).

export const distributingStatusSchema = z.enum(["distributing", "non_distributing"], {
  message: "Select distributing status",
});

export const annualReturnFederalSchema = z
  .object({
    corporation: corporationIdSchema,
    /** Corporations Canada Corporate Key: authorizes online filing for the corporation. */
    companyKey: z.string().trim().min(4, "Required").max(40),
    anniversaryDate: z.string().trim().min(8, "Required").max(20),
    fiscalYearEnd: z.string().trim().min(8, "Required").max(20),
    distributingStatus: distributingStatusSchema,
    numberOfShareholders: z.number().int().min(1).max(1_000_000),
    /** Did anything change since the prior return? */
    informationCurrent: z.boolean(),
    registeredOfficeChanged: z.boolean(),
    newRegisteredOffice: addressSchema.optional(),
    directorsChanged: z.boolean(),
    directors: z.array(currentDirectorSchema).max(20).optional(),
    officersChanged: z.boolean(),
    officers: z.array(currentOfficerSchema).max(20).optional(),
    contact: contactSchema,
  })
  .merge(billingSchema)
  .superRefine((data, ctx) => {
    if (data.corporation.jurisdiction !== "federal") {
      ctx.addIssue({
        path: ["corporation", "jurisdiction"],
        code: z.ZodIssueCode.custom,
        message: "Annual Return (Federal) is a CBCA filing",
      });
    }
    if (data.registeredOfficeChanged && !data.newRegisteredOffice) {
      ctx.addIssue({
        path: ["newRegisteredOffice"],
        code: z.ZodIssueCode.custom,
        message: "New registered office required when changed",
      });
    }
    if (data.directorsChanged && (!data.directors || data.directors.length === 0)) {
      ctx.addIssue({
        path: ["directors"],
        code: z.ZodIssueCode.custom,
        message: "Provide the current slate of directors",
      });
    }
    if (data.officersChanged && (!data.officers || data.officers.length === 0)) {
      ctx.addIssue({
        path: ["officers"],
        code: z.ZodIssueCode.custom,
        message: "Provide the current slate of officers",
      });
    }
  });

export type AnnualReturnFederalSubmission = z.infer<typeof annualReturnFederalSchema>;

// ── 4. Annual Resolutions (Ontario / Federal) ───────────────────────────────
//
// NOT a registry filing — these are minute-book documents. An annual meeting of
// shareholders is required within 15 months of the last one (OBCA s.94(1);
// CBCA s.133(1), which adds a 6-month-after-year-end outer limit), and written
// resolutions signed by all shareholders may be passed in place of the meeting
// (OBCA s.104(1); CBCA s.142(1)). The resolutions approve the financial
// statements (OBCA s.154 / CBCA s.155), elect directors, appoint officers, and
// either appoint an auditor or dispense with the audit by unanimous consent
// (OBCA s.148(1) / CBCA s.163(1)).
//
// Only people's names are captured here — the resolutions identify directors,
// officers, and shareholders by name; addresses are not recited, so we don't
// make the customer re-enter them.

/** A director elected / re-elected by the annual shareholder resolution. */
export const resolutionDirectorSchema = z.object({
  firstName: z.string().trim().min(1, "Required").max(100),
  lastName: z.string().trim().min(1, "Required").max(100),
});

export type ResolutionDirector = z.infer<typeof resolutionDirectorSchema>;

/** An officer appointed / re-appointed by the annual director resolution. */
export const resolutionOfficerSchema = z.object({
  firstName: z.string().trim().min(1, "Required").max(100),
  lastName: z.string().trim().min(1, "Required").max(100),
  position: z.enum(OFFICER_POSITIONS as unknown as [OfficerPosition, ...OfficerPosition[]], {
    message: "Select a position",
  }),
});

export type ResolutionOfficer = z.infer<typeof resolutionOfficerSchema>;

/**
 * A shareholder who signs the written resolution. Held as a single `name`
 * because a shareholder may be a corporation as well as an individual.
 */
export const resolutionShareholderSchema = z.object({
  name: z.string().trim().min(1, "Required").max(200),
  partyType: z.enum(["individual", "corporation"], { message: "Select a type" }),
  shareClass: z.string().trim().max(100).optional().or(z.literal("")),
});

export type ResolutionShareholder = z.infer<typeof resolutionShareholderSchema>;

/** How the resolutions deal with the audit requirement for the year. */
export const auditorTreatmentSchema = z.enum(
  ["dispense", "appoint_auditor", "appoint_accountant"],
  { message: "Select how the audit requirement is handled" }
);

export type AuditorTreatment = z.infer<typeof auditorTreatmentSchema>;

const annualResolutionBaseSchema = z
  .object({
    corporation: corporationIdSchema,
    /** Financial year the resolutions cover. */
    financialYearEnd: z.string().trim().min(8, "Required").max(20),
    /** Date the resolutions will be dated / signed. */
    resolutionDate: z.string().trim().min(8, "Required").max(20),
    /** Date of the last annual meeting or written resolutions, if any. */
    lastAnnualMeetingDate: z.string().trim().max(20).optional().or(z.literal("")),
    /** Are financial statements prepared and available to be approved? */
    financialStatementsAvailable: z.boolean(),
    auditorTreatment: auditorTreatmentSchema,
    /** Firm / person appointed — required unless the audit is dispensed with. */
    auditorName: z.string().trim().max(200).optional().or(z.literal("")),
    directors: z
      .array(resolutionDirectorSchema)
      .min(1, "At least one director is required")
      .max(20),
    officers: z
      .array(resolutionOfficerSchema)
      .min(1, "At least one officer is required")
      .max(20),
    shareholders: z
      .array(resolutionShareholderSchema)
      .min(1, "At least one shareholder is required")
      .max(20),
    /**
     * Written resolutions in lieu of a meeting must be signed by ALL
     * shareholders entitled to vote — confirmed here before we prepare them.
     */
    allShareholdersWillSign: z.literal(true, {
      message: "Written resolutions must be signed by all voting shareholders",
    }),
    additionalMatters: z.string().trim().max(2000).optional().or(z.literal("")),
    contact: contactSchema,
  })
  .merge(billingSchema);

function refineAnnualResolution(
  data: z.infer<typeof annualResolutionBaseSchema>,
  ctx: z.RefinementCtx
) {
  if (data.auditorTreatment !== "dispense" && !data.auditorName) {
    ctx.addIssue({
      path: ["auditorName"],
      code: z.ZodIssueCode.custom,
      message: "Name of the auditor or accountant is required",
    });
  }
}

export const annualResolutionOntarioSchema = annualResolutionBaseSchema.superRefine(
  (data, ctx) => {
    if (data.corporation.jurisdiction !== "ontario") {
      ctx.addIssue({
        path: ["corporation", "jurisdiction"],
        code: z.ZodIssueCode.custom,
        message: "Annual Resolutions (Ontario) is an OBCA service",
      });
    }
    refineAnnualResolution(data, ctx);
  }
);

export const annualResolutionFederalSchema = annualResolutionBaseSchema.superRefine(
  (data, ctx) => {
    if (data.corporation.jurisdiction !== "federal") {
      ctx.addIssue({
        path: ["corporation", "jurisdiction"],
        code: z.ZodIssueCode.custom,
        message: "Annual Resolutions (Federal) is a CBCA service",
      });
    }
    refineAnnualResolution(data, ctx);
  }
);

export type AnnualResolutionSubmission = z.infer<typeof annualResolutionBaseSchema>;

// ── 5. Notice of Change (bi-jurisdictional, bundled) ────────────────────────
//
// A single filing that bundles multiple change types. Cheaper than filing each
// change as a separate amendment. Customer picks what's changing; the wizard
// surfaces sub-forms for each. Reuses the directorOfficerChangeSchema from
// amendmentSchemas so the per-change row UI is identical to Change of Director
// / Officer.

export const noticeChangeTypeSchema = z.enum(
  ["registered_office", "mailing_address", "directors_officers"],
  { message: "Select at least one change type" }
);

export type NoticeChangeType = z.infer<typeof noticeChangeTypeSchema>;

export const noticeOfChangeSchema = z
  .object({
    corporation: corporationIdSchema,
    /** What's being changed — multi-select. */
    changeTypes: z
      .array(noticeChangeTypeSchema)
      .min(1, "Select at least one change")
      .max(3),
    /** Registered office — required when changeTypes includes registered_office. */
    newRegisteredOffice: addressSchema.optional(),
    /** Mailing address — required when changeTypes includes mailing_address. */
    newMailingAddress: addressSchema.optional(),
    /** Director / officer changes — required when changeTypes includes directors_officers. */
    directorOfficerChanges: z
      .array(directorOfficerChangeSchema)
      .max(20)
      .optional(),
    effectiveDate: z.string().trim().min(8, "Required").max(20),
    contact: contactSchema,
  })
  .merge(billingSchema)
  .superRefine((data, ctx) => {
    if (data.changeTypes.includes("registered_office") && !data.newRegisteredOffice) {
      ctx.addIssue({
        path: ["newRegisteredOffice"],
        code: z.ZodIssueCode.custom,
        message: "New registered office required",
      });
    }
    if (data.changeTypes.includes("mailing_address") && !data.newMailingAddress) {
      ctx.addIssue({
        path: ["newMailingAddress"],
        code: z.ZodIssueCode.custom,
        message: "New mailing address required",
      });
    }
    if (
      data.changeTypes.includes("directors_officers") &&
      (!data.directorOfficerChanges || data.directorOfficerChanges.length === 0)
    ) {
      ctx.addIssue({
        path: ["directorOfficerChanges"],
        code: z.ZodIssueCode.custom,
        message: "Add at least one director or officer change",
      });
    }
  });

export type NoticeOfChangeSubmission = z.infer<typeof noticeOfChangeSchema>;

// ── 7. Corporation Profile Report ───────────────────────────────────────────
//
// Ontario Business Registry search product (Profile Report, $8 government fee,
// included in our flat price). The registry is searched by name or number, so
// the legal name is required and the number is optional but speeds the match.
// Federal corporations active in Ontario also have an Ontario registry record,
// but it holds only basic information (status shows "Refer to Jurisdiction" and
// no directors/officers are listed), per ontario.ca/page/guide-corporation-profile-report.

export const corporationProfileReportSchema = z
  .object({
    corporation: z.object({
      jurisdiction: corporationIdSchema.shape.jurisdiction,
      corpName: corporationIdSchema.shape.corpName,
      corpNumber: z.string().trim().max(50).optional().or(z.literal("")),
      businessNumber: corporationIdSchema.shape.businessNumber,
    }),
    /** Optional: what the report is for (bank, lender, due diligence...). */
    purpose: z.string().trim().max(500).optional().or(z.literal("")),
    contact: contactSchema,
  })
  .merge(billingSchema);

export type CorporationProfileReportSubmission = z.infer<typeof corporationProfileReportSchema>;

// ── Discriminated union for the API route ───────────────────────────────────

export const complianceRequestSchema = z.discriminatedUnion("service", [
  z.object({ service: z.literal("initial-return-on"), payload: initialReturnOntarioSchema }),
  z.object({ service: z.literal("annual-return-on"), payload: annualReturnOntarioSchema }),
  z.object({ service: z.literal("annual-return-federal"), payload: annualReturnFederalSchema }),
  z.object({ service: z.literal("annual-resolution-on"), payload: annualResolutionOntarioSchema }),
  z.object({ service: z.literal("annual-resolution-federal"), payload: annualResolutionFederalSchema }),
  z.object({ service: z.literal("notice-of-change"), payload: noticeOfChangeSchema }),
  z.object({ service: z.literal("corporation-profile-report"), payload: corporationProfileReportSchema }),
]);

export type ComplianceRequest = z.infer<typeof complianceRequestSchema>;

// Re-exported for the API route's typing convenience.
export type { AmendmentJurisdiction };
