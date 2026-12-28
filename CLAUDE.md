# Korporex

Korporex (korporex.ca) is an online incorporation and corporate filing service for Canadian businesses, run by Korporex Business Solutions Inc. Customers order federal and Ontario filings, NUANS reports and trademark searches and pay through Stripe. Order details reach the owner by email and in the admin, and the filings are done by hand. The repo also holds the owner's admin (`/dashboard`) and the company's own bookkeeping (K-Books).

GitHub `Hadri-Dev/KORPOREX`. A push to `main` deploys to production on Vercel. The owner is not a developer: they direct the work in plain language and review it on the live site and on GitHub.

@AGENTS.md

## Tracking files

- [progress.md](progress.md): read the "Now" section at the start. When a piece of work is finished, add one entry at the top of the log, three lines at most (what changed and why, how it was checked, what is left). Detail goes in the commit message. Older months are in [progress-archive.md](progress-archive.md); search it, do not read it whole.
- [known-issues.md](known-issues.md): open problems in the product. Search it for the area you are about to touch, and fix small adjacent entries while you are there.
- [action-items.md](action-items.md): things waiting on a person (the owner, the accountant). Read it at the start; add to it whenever work leaves a step for someone, such as a migration to run.

Update them in the same commit as the work, in plain words, with dates written as `2026-12-24`.

## Commands and checks

- `npm run dev`: local site on `http://localhost:3000`
- `npx tsc --noEmit`: type check (strict mode; fix type errors at the source, no `as any` or `@ts-ignore`)
- `npm test`: tests in `test/` (tsx + node:test). The K-Books tests run the real migrations on an in-memory Postgres.
- `npx eslint <files you touched>`: lint. The full `npm run lint` still reports about 30 old errors from the Next.js 16 upgrade (see known-issues.md); do not add new ones.
- `npm run build`: production build

Before a push: type check and tests pass, lint is clean on the files you touched, and the build passes for anything beyond a text change. For a visible change, look at the page in a browser at phone and desktop widths. Then commit and push in one step.

## Stack

Next.js 16 (App Router) and React 19, TypeScript, Tailwind 3, `next-intl` 4, React Hook Form with Zod, Stripe hosted Checkout, Supabase (Postgres, file storage, business-account logins), Google Workspace (Gmail SMTP) through nodemailer, Vercel with cron jobs in `vercel.json`. Next.js 16 renamed middleware: the file is `src/proxy.ts`.

`.env.local.example` lists every environment variable with setup notes. Without keys the site still runs locally: with no Stripe key the order routes skip payment and go straight to the confirmation page with `?dev=1`, and with no Google mail login, emails are not sent. Both are for local work only. Production must never run without the live keys.

## What Korporex is and is not

- **Not a law firm.** Korporex prepares and files documents. It is not licensed to give legal advice, so nothing on the site may describe Korporex, its staff or its services as legal advice, legal services, legal consulting, advisory or counsel. Say "online incorporation platform", "document preparation service" or "filing service". The word "lawyer" is fine when it means someone else ("you should speak with a lawyer", "using Korporex does not require a lawyer"). The footer disclaimer "Korporex is not a law firm and does not provide legal advice" stays.
- **Separate from Hadri Law.** They are independent businesses and brands. The one connection is the paid consultation at `/legal-consultation`, which refers the customer to an independent lawyer (`src/lib/legalConsult.ts`). Keep that wording: the lawyer is independent, and Korporex is not the one giving advice.
- **Federal and Ontario only.** British Columbia was taken off the site on 2026-04-27. Its code and copy are kept in `src/archive/bc/` with restore steps in the README there.
- **Canadian throughout.** Canadian terms, statutes, agencies, GST/HST and postal codes. Tone: professional and approachable, written for entrepreneurs; simple and fast ("100% online").
- **Colours.** The Tailwind classes named `navy-*` are forest green (`#1B4332`), not blue; the name is historical. `gold-500` is the accent (`#C5A35A`) and `cream-50` the off-white background.

## How the site is put together

- Every public page lives under `src/app/[locale]/`, and the root layout is `src/app/[locale]/layout.tsx`. There is no `src/app/layout.tsx`.
- The owner's pages live under `src/app/(private)/` with their own root layout: English only, not indexed, outside the translated site.
- `src/proxy.ts` does three things in order: the owner gate, `next-intl` locale routing, and the launch-mode gate. Launch mode has been off since 2026-05-25 (`LAUNCH_MODE_HOSTS` is empty); the `/soon` page it used is still there.
- **The proxy does not cover `/api/*`.** Every admin-only API route must begin with `requireAdminOrUnauthorized()` from `src/lib/adminApiAuth.ts`, or it is open to the public.
- Pages are server components. Forms and other interactive parts are separate client components imported into the page.
- Prices and tax are worked out on the server in `src/lib/pricing.ts`. Never trust a total sent by the browser.

## Translations

The site runs in English (default, no prefix), French (`/fr`) and Spanish (`/es`), set in `src/i18n/routing.ts`. `messages/en.json`, `fr.json` and `es.json` must always have the same keys.

- No visible text is hard-coded in a page under `[locale]/`: buttons, labels, placeholders, errors, alt text and aria-labels all come from a translation key. Add a new key to all three files in the same edit. If you cannot translate it properly, put the English text in for now and log it in known-issues.md.
- Use `Link`, `useRouter`, `usePathname` and `redirect` from `@/i18n/navigation`, not from `next/link` or `next/navigation`, so links keep the visitor's language. `notFound` from `next/navigation` is fine.
- Server components use `getTranslations()` from `next-intl/server`; client components use `useTranslations()`. Every page under `[locale]/` calls `setRequestLocale(locale)` so it can be built statically.
- A page that needs `t.rich()` with React elements is split into a server `page.tsx` (metadata and `setRequestLocale`) and a client `...Body.tsx`, because those callbacks cannot cross from server to client. `page.tsx` with `HomePageBody.tsx` is the model.
- API routes are not under `[locale]/`. They take the visitor's language from the request and use it for emails and errors. Stripe `success_url` and `cancel_url` carry the locale prefix so the customer returns to a page in their language.
- Guides have a different slug in each language, and their language tags are built in `src/lib/seoMeta.ts`. Do not add a second set of hreflang tags.
- Use `useFormatter()` or `getFormatter()` for dates, numbers and money that differ by language.

As of 2026-12-27 (checked on the live site), every page in the sitemap is translated except three: order, terms and privacy. Business account pages are also still English (tracked in known-issues.md). The list of translated pages is `BODY_TRANSLATED_PATHS` in `src/lib/seoMeta.ts`; a page on that list gets its own French and Spanish address in the sitemap, and a page off it points Google to the English address. Service pages and order forms keep their text in per-page copy files (`src/lib/serviceContent/`, `incorporateCopy.ts`), not in `messages/`. When you edit a page that is still English, move the text you touch into translations.

## Payments: Stripe Checkout

Flow: last wizard step → `POST /api/incorporate` → the server emails a "[PENDING]" intake and creates a Checkout Session → the browser goes to stripe.com → Stripe calls `POST /api/stripe-webhook` → the webhook emails "[PAID]" → Stripe returns the customer to the confirmation page, which verifies the session. The other order routes follow the same pattern.

- **Orders use hosted Checkout, with no card fields on our pages.** Card data only touches stripe.com, which keeps Korporex out of card-security (PCI) scope. The one exception is business account signup (`/business/signup`), which uses Stripe's own embedded card field to save a card for monthly invoices; the card details still go straight to Stripe.
- **The order reference** (`KPX-YYYYMMDD-XXXX`, `src/lib/orderRef.ts`) ties the "[PENDING]" email, which holds the full submission, to the "[PAID]" email. Stripe metadata is too small to hold the submission.
- **The intake email is sent before payment on purpose**, so abandoned orders can be followed up. Only the "[PAID]" email means money moved.
- **Tax is a separate line item** named like "Tax (13%, ON)". Stripe Tax is not enabled. Invoices and the K-Books Stripe import both find the tax by that name (`TAX_LINE` in `src/lib/books/stripeImport.ts`); if a checkout route renames the line, change it there too.
- **The webhook verifies the signature on the raw body** (`req.text()`). Never parse the body as JSON before `stripe.webhooks.constructEvent`.
- The webhook handles `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and for business accounts `invoice.paid` and `invoice.payment_failed`. A new event type must also be switched on for the endpoint in the Stripe dashboard.
- Local webhook testing: `stripe listen --forward-to localhost:3000/api/stripe-webhook`, then put the printed `whsec_...` in `.env.local`. Test card `4242 4242 4242 4242`.

## Database: Supabase

- Structure changes are numbered SQL files in `supabase/migrations/`. They are **not** run by a deploy: the owner runs each one in the Supabase SQL editor. So write code that still loads when its migration has not been run yet (show a set-up notice instead of failing), and add an entry to action-items.md for every new migration until it has been run.
- Never edit a migration that has already been run in production. Add a new numbered one.
- The project is on Supabase's free plan, which pauses after about 7 days with no activity. `.github/workflows/supabase-keepalive.yml` prevents that; do not remove it.
- Plain table reads through the API stop at 1,000 rows without saying so. Use a database function for anything that must be complete.

## Owner section (`/admin` and `/dashboard`)

One owner signs in at `/admin` with `ADMIN_USERNAME` and `ADMIN_PASSWORD`; the server sets a signed session cookie (`src/lib/adminAuth.ts`, 7 days) and `src/proxy.ts` sends anyone without it from `/dashboard/*` back to `/admin`.

- New owner pages go under `src/app/(private)/dashboard/<name>/`, and the path is added to `isOwnerPath()` in `src/proxy.ts` if it is not already covered. Never put owner pages under `[locale]/`.
- New owner API routes check the session themselves (see "The proxy does not cover `/api/*`" above).
- Business accounts (`/business`, migration 0008) are customer logins with monthly billing. They use Supabase Auth and their own session secret (`src/lib/businessAuth.ts`), kept separate from the owner's so that rotating one does not sign the other out.

## Invoices for customers

On a paid order's page in the admin, "Download invoice (PDF)" makes an invoice from the order's Stripe record (`src/lib/invoice.ts`, drawn by `src/lib/invoicePdf.ts`). Nothing is stored: the invoice number is the order reference, so the same order always gives the same invoice. Korporex's legal name, address and GST/HST number are in `src/lib/company.ts`; the address is read from the footer text in `messages/en.json`, so a change to the footer changes the invoice. This is not Stripe Invoicing, which the owner declined because of its fee.

## K-Books (`/dashboard/k-books`): Korporex's own bookkeeping

K-Books replaces QuickBooks Online for Korporex Business Solutions Inc. (fiscal year end December 31, quarterly GST/HST, RBC). Owner only, Canadian rules only (CRA, Excise Tax Act, GIFI). The owner named it K-Books on 2026-12-12; "QuickBooks Online" always means the Intuit product it replaces. Two migration files still say `/dashboard/quickbooks` in a comment because they had already been run.

- **Rules** live in `src/lib/books/`: `chart.ts` (built-in chart of accounts with GIFI codes; add accounts and "Other money" movements here only), `entries.ts` (turns a form into a balanced entry), `hst.ts` (quarters and return lines), `store.ts` (one database function call per read or write), `yearEnd.ts` (Excel package). The owner's renamed and added expense categories are in table `books_categories` and are layered on by `buildChart`; never read the built-in list directly, take a `Chart` from `loadChart`.
- **Safeguards** are in `supabase/migrations/0009_books.sql`. Do not weaken them:
  - Entries and postings can never be edited or deleted (CRA audit trail). Mistakes are fixed with `books_void_entry`. The owner's "Edit" button is `books_replace_entry` (0011): it cancels the old entry and posts a corrected one. Never add a path that rewrites or deletes a row.
  - Money is whole cents; debits positive, credits negative; every entry sums to zero.
  - A GST/HST return covers every unfiled entry dated on or before the period end. A filed return never changes; late items go on the next return.
  - Read and write only through the `books_*` functions (`supabaseBooksRpc`), because of the 1,000-row limit above.
- **Messages for the owner** raised in SQL use SQLSTATE `KB001`; they and `InputError` come back as a 400 with readable text. Anything else is a 500.
- **Credit card statements** (migration 0010): the owner uploads the RBC statement PDF on the Expenses tab. `statementPdf.ts` turns it into text lines, `cardStatement.ts` reads them and refuses a statement whose lines do not add up to its printed balance (never loosen that check), `cardImport.ts` builds the entries. Each line is keyed by RBC's 23-digit reference so it cannot be added twice.
- **Stripe sales**: `stripeActivity.ts` reads payments, refunds and payouts (read-only) and `stripeImport.ts` turns them into entries. The daily cron adds only what needs no judgment, from `BOOKS_START_DATE`. Stripe items share `books_card_lines` with statement lines ("stripe:" prefix).
- **Starting balances and backup** (migration 0012): the balances carried over from QuickBooks Online are one entry of kind `opening` (`opening.ts`, `books_set_opening`); retained earnings is the balancing figure, never typed. Opening entries are left out of the GST/HST return and of the filing-order check (`books_counts_for_filing`); keep it that way for any new report built from the tax accounts. `books_backup` returns every books table as one document; when a new `books_*` table is added, add it there too, or the owner's backup silently misses it.
- **Receipt reading**: "Enter this one" reads the receipt in the browser (`k-books/receiptReader.ts`) and `receiptText.ts` pre-fills the form. It only ever pre-fills; nothing is saved without the owner's click. Only GST/HST counts as tax, and foreign-currency totals are not filled in. Receipts are not sent to an outside service without the owner's say-so (they chose the free in-browser reader on 2026-12-15).
- **Closed years** (migration 0013): the owner closes a year on the Year-end tab once the accountant has it. A trigger on `books_entries` then refuses any entry dated in that year, whatever code path makes it. Do not add a way around it; an adjustment means reopening the year.
- **Tests**: any change to the books migrations or `src/lib/books/` must keep `npm test` passing.
- **Never commit a real statement or receipt.** The fixtures in `test/books/` are made up.
- **Records**: the books must stay retrievable in Canada, and the general ledger is kept for the life of the corporation plus 2 years. Read the K-Books entries in known-issues.md before changing where data is stored.

## Keeping the NAICS list in step with Ontario (monthly rule)

The NAICS code a customer picks must be one the Ontario Business Registry accepts. Ontario has no list of its own: its form instructions send filers to Statistics Canada catalogue 12-501-X, so `src/lib/naics.ts` is generated from that catalogue's current edition and never hand-edited.

- **Every month** (owner's standing rule, 2026-11-29; `.github/workflows/naics-sync.yml` does this on the 1st and emails the repo owner if it fails): run `node scripts/sync-naics.mjs --check`. "In sync" means nothing to do.
- If it reports differences, run `node scripts/sync-naics.mjs` to rewrite the list, then `npx tsc --noEmit`, log the added, removed and renamed codes in progress.md, commit and push.
- If Statistics Canada has published a newer edition of the catalogue (NAICS Canada 2027 is planned for January 2027), update `SOURCE_URL` and `EDITION` in the script and the "NAICS 2022" footer text in `NaicsCombobox.tsx`, then regenerate.
- To add a code by request: do not. If it is a real code it is already in the list; if it is missing, the list is out of date, so sync it.
