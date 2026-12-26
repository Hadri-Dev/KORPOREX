import nodemailer, { type Transporter } from "nodemailer";
import { htmlToText } from "./htmlToText";

// Server-side transactional mailer. Sends through Google Workspace (Gmail SMTP)
// using the shared contact@korporex.ca mailbox. Routes call `sendMail()` and
// gracefully no-op in dev when GOOGLE_SMTP_USER/PASS are unset (mirrors the
// stripe.ts pattern in `src/lib/stripe.ts`).
//
// This must be the same provider that receives mail for korporex.ca: order
// emails go from contact@ to contact@, and a provider that hosts the domain
// delivers those to its own mailbox whatever the MX records say.

export const CONTACT_ADDRESS = "contact@korporex.ca";

export type Recipient = { email: string; name?: string };

// Shape used by callers. `content` is base64-encoded; nodemailer accepts the
// `encoding: "base64"` hint and decodes before sending.
export type EmailAttachment = { filename: string; content: string };

export type Mailable = {
  subject: string;
  html: string;
  to: Recipient[];
  bcc?: Recipient[];
  replyTo?: Recipient;
  attachments?: EmailAttachment[];
};

let cached: Transporter | null = null;

function getTransporter(): Transporter | null {
  const user = process.env.GOOGLE_SMTP_USER?.trim();
  // Google shows app passwords in groups of four; the spaces are not part of it.
  const pass = process.env.GOOGLE_SMTP_PASS?.replace(/\s/g, "");
  if (!user || !pass) return null;
  if (cached) return cached;
  cached = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
  });
  return cached;
}

export function isMailerConfigured(): boolean {
  return !!(process.env.GOOGLE_SMTP_USER && process.env.GOOGLE_SMTP_PASS);
}

function formatRecipient(r: Recipient): string {
  if (!r.name) return r.email;
  const safeName = r.name.replace(/"/g, '\\"');
  return `"${safeName}" <${r.email}>`;
}

export async function sendMail(
  m: Mailable,
  tag: string
): Promise<{ ok: true; dev: boolean }> {
  const tx = getTransporter();
  if (!tx) {
    console.warn(`[${tag}] GOOGLE_SMTP_USER/PASS not set — submission logged, not sent`);
    console.log(`[${tag}] would send:`, {
      subject: m.subject,
      to: m.to.map((r) => r.email),
      attachmentCount: m.attachments?.length ?? 0,
    });
    return { ok: true, dev: true };
  }

  await tx.sendMail({
    from: formatRecipient({ email: CONTACT_ADDRESS, name: "Korporex" }),
    to: m.to.map(formatRecipient),
    bcc: m.bcc?.length ? m.bcc.map(formatRecipient) : undefined,
    replyTo: m.replyTo ? formatRecipient(m.replyTo) : undefined,
    subject: m.subject,
    // Plain-text alternative next to the HTML: spam filters mark down
    // HTML-only mail.
    text: htmlToText(m.html),
    html: m.html,
    attachments: m.attachments?.map((a) => ({
      filename: a.filename,
      content: a.content,
      encoding: "base64",
    })),
  });

  return { ok: true, dev: false };
}
