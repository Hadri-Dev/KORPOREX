import messages from "../../messages/en.json";
import { CONTACT_ADDRESS } from "./mailer";

// What Korporex prints about itself on documents it issues (invoices). The
// street address is the one in the site footer, so the two cannot drift apart.

export const COMPANY = {
  legalName: "Korporex Business Solutions Inc.",
  addressLines: [messages.footer.addressLine1, messages.footer.addressLine2.replace(/\s+/g, " "), "Canada"],
  email: CONTACT_ADDRESS,
  website: "korporex.ca",
  /** GST/HST registration number, given by the owner on 2026-12-15. A buyer needs it on the invoice to claim the tax. */
  gstHstNumber: "743904765 RT0001",
} as const;
