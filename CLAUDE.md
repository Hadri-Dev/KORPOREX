# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Inherits from** [`../CLAUDE.md`](../CLAUDE.md) — the universal development guidelines (project structure, tracking files, hard rules, session workflow). Read both at session start.

## Tracking Files

- [`progress.md`](progress.md) — current state, recent edits, next steps (update after every edit)
- [`known-issues.md`](known-issues.md) — open bugs, deferred decisions, technical debt (read before editing nearby code)

If either file is missing, create it from the templates in [`../CLAUDE.md`](../CLAUDE.md) before doing other work.

## Quick Start

- **Dev server**: `npm run dev` — runs on `http://localhost:3000`
- **Build**: `npm run build` — builds for production
- **Lint**: `npm run lint` — runs ESLint (Next.js config)
- **Tests**: `npm test` — runs `test/**/*.test.ts` (tsx + node:test)
- **Production server**: `npm start` — after building

TypeScript is in **strict mode** (`tsconfig.json`) — no implicit `any`, strict null checks. Resolve type errors at the source; do not use `as any` or `// @ts-ignore` to silence them.

## Environment Variables

Copy `.env.local.example` to `.env.local` (gitignored) and fill in. For Vercel, add the same variables in the project dashboard under **Settings → Environment Variables**, or via `vercel env add <NAME>` if the project is linked with `vercel link`.

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | No (feature-gated) | Enables Google Places address autocomplete in the incorporation wizard. Without it, address inputs fall back to plain text (the wizard still works). The `NEXT_PUBLIC_` prefix exposes the key to the browser — it must be HTTP-referrer restricted and API-scoped to Maps JavaScript + Places in Google Cloud Console. See `.env.local.example` for setup steps. |
| `BREVO_API_KEY` | No (degrades) | Transactional email API key. `/api/contact` (contact + hero forms) and `/api/incorporate` (wizard intake) use it to email submissions to `contact@korporex.ca`. Without it, both routes log to the server console and return success — so local dev isn't blocked. |
| `STRIPE_SECRET_KEY` | No (degrades) | Server-side Stripe key (`sk_test_...` for test mode, `sk_live_...` for live). `/api/incorporate` creates a Checkout Session when set. Without it, the wizard falls back to redirecting straight to `/incorporate/confirmation?dev=1` — useful for local dev, **must not ship to prod without the live key**. |
| `STRIPE_WEBHOOK_SECRET` | No (degrades) | Signing secret for `/api/stripe-webhook`. Locally, get this from `stripe listen --forward-to localhost:3000/api/stripe-webhook`. In prod, each Stripe Dashboard webhook endpoint has its own `whsec_...`. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | No (currently unused) | Reserved for future migration to Stripe Elements / Embedded Checkout. Not referenced by current code (hosted Checkout doesn't need it client-side). |
| `NEXT_PUBLIC_SITE_URL` | No (degrades) | Absolute origin used to build Stripe `success_url` / `cancel_url`. Falls back to `VERCEL_URL` then `http://localhost:3000`. Set explicitly on Vercel once DNS cuts over. |
| `ADMIN_USERNAME` | Yes for `/admin` | Single-owner username for the `/admin` login form. Compared case-insensitively. Without it, `/api/auth/login` returns 503. |
| `ADMIN_PASSWORD` | Yes for `/admin` | Plaintext password for the single-owner login. Without it, `/api/auth/login` returns 503. Rotate by changing this value (+ Vercel) and redeploying. |
| `ADMIN_SESSION_SECRET` | Yes for `/admin` | 32+ byte hex string used to sign the session JWT (HS256). Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Rotating it invalidates every active session immediately. |
| `CRON_SECRET` | Yes for office renewals | Vercel sends it as `Authorization: Bearer ...` to the daily cron `/api/cron/office-renewals` (see `vercel.json`). Without it the cron returns 503 and no renewal reminders go out. |
| `OFFICE_RENEWAL_SECRET` | No | Signs the private client links in renewal emails. Falls back to a derivation of `ADMIN_SESSION_SECRET`; rotating either invalidates links already emailed. |

## Payments — Stripe Checkout

**Flow**: wizard Step 7 → `POST /api/incorporate` → server sends "[PENDING]" email + creates Checkout Session → browser redirects to `session.url` (stripe.com) → Stripe posts to `POST /api/stripe-webhook` on success → webhook sends "[PAID]" follow-up email → Stripe redirects browser to `/incorporate/confirmation?session_id=...&ref=...` which verifies the session and displays the order ref.

**Key architecture decisions**:
- **Hosted Checkout, not Elements** — zero PCI scope on our server; card data only touches stripe.com. Switching to Embedded Checkout later is a small change (replace redirect with `Stripe.js` mount).
- **Order reference (`KPX-YYYYMMDD-XXXX`)** is generated in `src/lib/orderRef.ts` and shared between the "[PENDING]" intake email and the "[PAID]" webhook email. It's how the operator cross-references a paid order with its full submission data (which is only in the intake email — Stripe metadata is limited to ~500 chars/value).
- **Pricing recalculates server-side** in `src/lib/pricing.ts` — do not trust totals from the client. Tax is passed to Stripe as an explicit line item (we don't have Stripe Tax enabled).
- **Intake email fires before payment**, deliberately. Even abandoned carts are logged so the operator can follow up. The webhook's "[PAID]" email is the signal that money actually moved.
- **Webhook signature verification uses the raw body** (`req.text()`) — never parse the body as JSON before `stripe.webhooks.constructEvent`.
- **Card fields are NOT in the wizard UI** — Stripe's hosted page handles them. Step 7 collects billing name + billing address only; these are kept in our system and also passed as Stripe session metadata so the [PAID] email shows who paid.

**Test card**: `4242 4242 4242 4242` with any future expiry and any 3-digit CVC (Stripe test mode only — see `.env.local.example` for keys).

**Local webhook testing**:
```bash
# terminal 1
npm run dev
# terminal 2
stripe listen --forward-to localhost:3000/api/stripe-webhook
# paste the whsec_... it prints into STRIPE_WEBHOOK_SECRET in .env.local, then restart dev
```

**Production webhook**: add endpoint `https://<domain>/api/stripe-webhook` in Stripe Dashboard → Developers → Webhooks, subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`. Copy the endpoint's signing secret into Vercel as `STRIPE_WEBHOOK_SECRET`.

## Owner section (`/admin` → `/dashboard`)

Single-owner credentials-gated section. Login at [`/admin`](src/app/(private)/admin/page.tsx); authenticated landing at [`/dashboard`](src/app/(private)/dashboard/page.tsx). **Both live outside `[locale]/` deliberately** — English-only, not customer-facing, not localized, not indexed.

Both pages live in the `src/app/(private)/` route group. The parens in `(private)` are Next.js route-group syntax — they create a shared layout boundary without adding a URL segment, so the URLs stay `/admin` and `/dashboard` (no `/private` prefix).

**Flow**: visitor opens `/dashboard` → middleware checks `kpx_admin_session` cookie → missing/invalid → redirect to `/admin` → submits `{username, password}` to `/api/auth/login` → server constant-time compares both (username case-insensitively, password exactly), signs an HS256 JWT (7-day expiry) via [`src/lib/adminAuth.ts`](src/lib/adminAuth.ts), sets HttpOnly Secure SameSite=Lax cookie → redirect to `/dashboard`.

**Files**:
- [`src/app/(private)/layout.tsx`](src/app/(private)/layout.tsx) — own root layout (multi-root with `[locale]/`); `robots: noindex`. Wraps both `/admin` and `/dashboard`.
- [`src/app/(private)/admin/page.tsx`](src/app/(private)/admin/page.tsx) + [`LoginForm.tsx`](src/app/(private)/admin/LoginForm.tsx) — username + password form.
- [`src/app/(private)/dashboard/page.tsx`](src/app/(private)/dashboard/page.tsx) + [`LogoutButton.tsx`](src/app/(private)/dashboard/LogoutButton.tsx) — placeholder dashboard.
- [`src/app/api/auth/login/route.ts`](src/app/api/auth/login/route.ts) — Node runtime; `crypto.timingSafeEqual` for both compares; runs both compares regardless of which one fails so timing is uniform.
- [`src/app/api/auth/logout/route.ts`](src/app/api/auth/logout/route.ts) — clears the cookie.
- [`src/lib/adminAuth.ts`](src/lib/adminAuth.ts) — `signAdminSession()` / `verifyAdminSession()` via `jose` (works in both Edge and Node runtimes).
- [`src/middleware.ts`](src/middleware.ts) — owner gate runs first, ahead of next-intl + launch-mode. `/admin` is always allowed through; `/dashboard` and `/dashboard/*` redirect on missing/invalid cookie. Both paths are exempt from the launch-mode rewrite, so the owner can reach them even while `korporex.ca` serves the coming-soon page.

**Adding new owner pages**: drop them under `src/app/(private)/<segment>/page.tsx` so they share the private root layout, then update the `isOwnerPath()` helper in [`src/middleware.ts`](src/middleware.ts) to gate the new path. Do not add owner routes under `[locale]/` — they would inherit the localized chrome, locale prefix, and the launch-mode rewrite.

**Adding new owner API routes**: drop them under `src/app/api/auth/<segment>/route.ts` (or another sibling under `/api/`). **Middleware does not protect `/api/*`** (matcher excludes it), so each protected API route must verify the session itself by reading the `ADMIN_COOKIE_NAME` cookie and calling `verifyAdminSession(token)` from `@/lib/adminAuth`.

**Local dev login**: credentials are in `.env.local` (`ADMIN_USERNAME` / `ADMIN_PASSWORD`). Visit `http://localhost:3000/admin`.

## Invoices for customers

On a paid order's page in the admin, "Download invoice (PDF)" makes an invoice from the order's Stripe record (`src/lib/invoice.ts`, drawn by `src/lib/invoicePdf.ts`). Nothing is stored: the invoice number is the order reference, so the same order always yields the same invoice. Korporex's legal name, address and GST/HST number live in `src/lib/company.ts` (the address is read from the footer text in `messages/en.json`). The tax row is read from the checkout's tax line (`TAX_LINE` in `src/lib/books/stripeImport.ts`); if a checkout route renames that line, invoices and the K-Books Stripe import both stop seeing the tax. This is not Stripe Invoicing (declined by the owner for its fee).

## K-Books (`/dashboard/k-books`): Korporex's own bookkeeping

The owner named this page K-Books on 2026-12-12 (it was first labelled "QuickBooks"; "QuickBooks Online" always means the Intuit product it replaces). The two migration files still say `/dashboard/quickbooks` in a comment because they were already run in production.

Replaces QuickBooks Online for Korporex Business Solutions Inc. (fiscal year end December 31, quarterly GST/HST, RBC). Owner-only, inside the admin. Canadian rules only (CRA, Excise Tax Act, GIFI).

- **Rules** live in `src/lib/books/`: `chart.ts` (built-in chart of accounts with GIFI codes; add accounts and "Other money" movements here only. The owner's renamed and added expense categories are in table `books_categories` and are layered on by `buildChart`; never read the built-in list directly, take a `Chart` from `loadChart`), `entries.ts` (turns a form into a balanced entry), `hst.ts` (quarters and return lines), `store.ts` (one database function call per read or write), `yearEnd.ts` (Excel package).
- **Data and safeguards** live in `supabase/migrations/0009_books.sql`. Do not weaken them:
  - Entries and postings can never be edited or deleted (CRA audit trail). Fix mistakes with `books_void_entry`. The owner's "Edit" button is `books_replace_entry` (0011): it cancels the old entry and posts a corrected one. Never add a path that rewrites or deletes a row.
  - Money is whole cents; debits positive, credits negative; every entry sums to zero.
  - A GST/HST return covers every unfiled entry dated on or before the period end. A filed return never changes; late items go on the next return.
  - Read and write only through the `books_*` functions (`supabaseBooksRpc`). Plain table selects are capped at 1,000 rows by the API and would silently cut a ledger short.
- **Messages for the owner** raised in SQL use SQLSTATE `KB001`; they and `InputError` come back as a 400 with readable text. Anything else is a 500.
- **Credit card statements** (`supabase/migrations/0010_books_card_statements.sql`): the owner uploads the RBC statement PDF on the Expenses tab. `statementPdf.ts` turns it into text lines, `cardStatement.ts` reads them (and refuses a statement whose lines do not add up to its printed balance; never loosen that check), `cardImport.ts` builds the entries. Each line is keyed by RBC's 23-digit reference so it cannot be added twice. Never commit a real statement; the test fixture is made-up.
- **Stripe sales**: `stripeActivity.ts` reads payments, refunds and payouts (read-only), `stripeImport.ts` turns them into entries. The tax split comes from the checkout's own tax line name ("Tax (13%, ON)"), so if a checkout route changes how it names that line, change `TAX_LINE` there too. The daily cron adds only what needs no judgment, from `BOOKS_START_DATE`. Stripe items share `books_card_lines` with statement lines ("stripe:" prefix).
- **Starting balances and backup** (`supabase/migrations/0012_books_opening_and_backup.sql`, "Start and backup" tab): the balances carried over from QuickBooks Online are one entry of kind `opening` (`opening.ts`, `books_set_opening`); retained earnings is the balancing figure, never typed. Opening entries are left out of the GST/HST return and of the filing-order check (`books_counts_for_filing`); keep it that way for any new report built from the tax accounts. `books_backup` returns every books table as one document; when a new `books_*` table is added, add it there too, or the owner's backup zip silently misses it.
- **Receipt reading**: "Enter this one" reads the receipt in the browser (`k-books/receiptReader.ts`: `unpdf` for PDF text, `tesseract.js` for scans and photos) and `receiptText.ts` picks out date, supplier, total and GST/HST to pre-fill the form. It only ever pre-fills; never save from it without the owner's click. Only GST/HST counts as tax, and foreign-currency totals are not filled in. Receipts must not be sent to an outside service without the owner's say-so (they chose the free in-browser reader on 2026-12-15). Test receipts in `test/books/` are made up; never commit a real one.
- **Closed years** (`supabase/migrations/0013_books_year_lock.sql`): the owner closes a year on the Year-end tab once the accountant has it. A trigger on `books_entries` then refuses any entry dated in that year, whatever code path makes it. Do not add a way around the trigger; an adjustment means reopening the year. The card reads its state when the tab opens (not in `loadBooks`), so a not-yet-run migration never breaks the page; follow that pattern for new functions.
- **Tests**: `npm test` runs `test/books/` against the real migration on an in-memory Postgres (PGlite). Any change to the books migrations or `src/lib/books/` must keep them passing; add a new numbered migration for schema changes rather than editing one that has been run in production (0009 was run 2026-12-12).
- **Records**: the books must stay retrievable in Canada and the general ledger kept for the life of the corporation plus 2 years. See the K-Books entries in known-issues.md before changing where data is stored.

## Tech Stack

- **Framework**: Next.js 14 (App Router) with TypeScript
- **Styling**: Tailwind CSS (custom color palette)
- **Forms**: React Hook Form + Zod (type-safe validation)
- **Icons**: lucide-react
- **Fonts**: Playfair Display (serif headings) and Inter (body) via next/font/google
- **i18n**: `next-intl` v4 — locales `en` / `fr` / `es`, default English served unprefixed (`/`, `/about`, …), French and Spanish prefixed (`/fr/`, `/es/`); `/en/*` redirects to the unprefixed equivalent
- **Deployment**: GitHub → Vercel (auto-deploys on push to main)

## Internationalization (i18n) — non-negotiable for all new code

The site is **fully internationalized**. Every user-visible string must come from a translation key, **never hardcoded** in JSX.

### Architecture
- **Library**: `next-intl` v4
- **Supported locales**: `en` (default), `fr`, `es` — defined in [`src/i18n/routing.ts`](src/i18n/routing.ts). To add a locale, append it there, add `messages/<code>.json` mirroring `en.json`, and add a `LOCALE_LABELS` entry.
- **URL pattern**: `localePrefix: "as-needed"` — English (default) is served at the unprefixed root (`/`, `/about`, `/order`); French and Spanish use a prefix (`/fr/about`, `/es/order`). Visiting `/en/*` redirects to the unprefixed equivalent. The `[locale]` directory still drives routing — the param is `en` even when the URL has no prefix.
- **App directory**: every page lives under `src/app/[locale]/`. The root layout is [`src/app/[locale]/layout.tsx`](src/app/[locale]/layout.tsx) — there is **no `src/app/layout.tsx`**. API routes (`src/app/api/`) are not localized.
- **Middleware**: [`src/middleware.ts`](src/middleware.ts) composes `next-intl/middleware` (locale routing) with the launch-mode rewrite. Order matters — locale resolution runs first so the launch-mode redirect can target `/<locale>/soon`.
- **Server-side messages loader**: [`src/i18n/request.ts`](src/i18n/request.ts) — wired into `next.config.mjs` via `createNextIntlPlugin`.
- **Locale-aware navigation**: [`src/i18n/navigation.ts`](src/i18n/navigation.ts) re-exports `Link`, `useRouter`, `usePathname`, `redirect`, `getPathname` that are locale-aware.
- **Language switcher**: [`src/components/layout/LanguageSwitcher.tsx`](src/components/layout/LanguageSwitcher.tsx), top-right of [`Navbar`](src/components/layout/Navbar.tsx) and [`SoonPageBody`](src/app/[locale]/soon/SoonPageBody.tsx).

### Translation files

`messages/en.json`, `messages/fr.json`, `messages/es.json` — **must stay structurally identical** (same keys/nesting in all three). Adding a key to one means adding it to all three.

Namespaces in use today: `metadata`, `common`, `languageSwitcher`, `nav`, `footer`, `soon`, `heroContactForm`, `home`. New namespaces (e.g. `pricing`, `services`, `faq`, `incorporate`, `legalConsult`, `articles`, `terms`, `privacy`) should be added when the corresponding pages are converted.

### Mandatory rules for every code change

1. **No hardcoded user-visible strings.** Any text rendered to the customer (buttons, labels, placeholders, error messages, headings, body copy, alt text, aria-labels, tooltips, validation messages) **must** come from a translation key.
2. **Imports**:
   - `import { Link } from "@/i18n/navigation"` — never `import Link from "next/link"` for internal app routes.
   - `import { useRouter, usePathname, redirect } from "@/i18n/navigation"` — never the equivalents from `next/navigation`. (`notFound` from `next/navigation` is fine.)
3. **Server vs client components**:
   - Server components use `getTranslations()` (async) from `next-intl/server`.
   - Client components use `useTranslations()` from `next-intl`.
   - If a server-component page needs `t.rich()` with React-element callbacks, **split the page into a server entry (`page.tsx` with `generateMetadata` + `setRequestLocale`) and a client body (`PageNameBody.tsx` with `"use client"`)**. The reason: `t.rich()` callbacks can't serialize across the server-to-client boundary that `NextIntlClientProvider` introduces. Pattern is in [`src/app/[locale]/page.tsx`](src/app/[locale]/page.tsx) + [`src/app/[locale]/HomePageBody.tsx`](src/app/[locale]/HomePageBody.tsx) and the `/soon` equivalent.
4. **Locale prop on layout**: every page under `[locale]/` must call `setRequestLocale(locale)` (in the server component) so static rendering works.
5. **API routes** (`src/app/api/*`): not under `[locale]/`. Accept the visitor's locale via `accept-language` header or an explicit `locale` field in the request body, then use it for any user-facing email/error text.
6. **Dynamic data** (e.g. `src/app/[locale]/guides/articles.ts`): structure such that the rendering page reads localized content from messages JSON or a per-locale file. Don't hardcode English-only strings in shared data files that pages render directly.
7. **Adding a key**: add it to all three messages files (`en.json`, `fr.json`, `es.json`) in the same edit. Even a new English-only string must have FR/ES entries (use the English text temporarily and flag for translation in [`known-issues.md`](known-issues.md) — never leave a key missing).
8. **Date / number / currency formatting**: use `useFormatter()` / `getFormatter()` from next-intl with the appropriate `numbering`, `currency`, etc. options. Don't hand-roll locale-specific formatting (e.g. `$499 CAD` is fine for all locales since it's already locale-neutral; but if formatting differs per language, use the formatter).
9. **HTML `lang` attribute**: set in [`src/app/[locale]/layout.tsx`](src/app/[locale]/layout.tsx) as `<html lang={locale}>`. Don't override elsewhere.

### Translation status (as of last conversion pass)

Fully translated to FR/ES: nav, footer, language switcher, common UI, soon page, homepage, hero/soon contact forms, all metadata.

**Pages still in English regardless of locale** (move under `[locale]/` complete, but text not yet extracted): about, contact, faq, pricing, services, resources index, resource articles, terms, privacy, incorporate wizard (8 steps), legal-consultation flow, both confirmation pages. Tracked as a `[high]` known-issue. When you edit any of these pages, **convert the strings you touch to translation keys** rather than leaving them hardcoded.

### Common pitfalls

- Do not call `useTranslations` inside a `.map()` callback — that violates Rules of Hooks. Pull all needed translations at the top of the component, then reference them inside the loop.
- The launch-mode middleware rewrites `/` → `/en/soon` (and `/fr/`, `/es/` equivalents) on production hosts. When testing /soon, hit `https://korporex.vercel.app/<locale>/soon` directly or use a non-launch-mode host.
- Stripe `success_url` and `cancel_url` should include the locale prefix so the customer lands back on the same-language confirmation page. When updating those URLs in `/api/incorporate` or `/api/legal-consult`, prepend the locale from the request.

## Project Context

**Korporex** is an online business incorporation platform for Canadian entrepreneurs. It handles federal and provincial (Ontario, BC) incorporation with a modern, design-forward web experience.

⚠️ **CRITICAL: Korporex is NOT a law firm and does NOT provide legal advice.** This is non-negotiable. Never frame Korporex as providing legal services, consulting, or advisory. The platform is a document preparation and filing service only. All content must make this distinction clear.

**Korporex is completely separate from Hadri Law.** They are independent entities with no affiliation. Do not confuse or combine the two brands.

## Key Design Decisions

### Color Palette

The Tailwind config uses the class name `navy-` for forest green (#1B4332) for historical reasons. All `navy-900`, `navy-50`, etc. are shades of green, not blue. `gold-500` is the warm gold accent (#C5A35A). `cream-50` is an off-white background (#FAFAF8).

### Navigation Structure

**Navbar tabs** (in order): Services, Pricing, About, FAQ, Resources, Contact
- The K logo links home
- "Incorporate Now" button in nav always points to `/incorporate`
- Removed "Home" tab because the logo provides home navigation

**Sidebar resources pages** (e.g., `/faq`) use client-side state for filtering/selection (see AccordionItem in `src/app/faq/page.tsx`).

### Page Architecture

Each main page is a server component (no `"use client"` at the top level). Form and interactive UI is split into separate client components:
- `src/components/HeroContactForm.tsx` — interactive form in hero section
- `src/app/incorporate/page.tsx` — 8-step multi-step form with local React state

When a new interactive feature is needed, extract it as a separate client component and import it into the server page.

### Forms & Validation

Multi-step forms use:
1. **React Hook Form** (`useForm`, `useFieldArray`) for state and submission
2. **Zod schemas** for runtime validation
3. **Local React state** (`useState`) to track the current step and form data
4. **Backends**: `/api/contact` (hero + contact-page forms) and `/api/incorporate` (wizard Step 7) — both POST JSON and return `{ ok }` / `{ url }` / `{ error }`. See **Payments — Stripe Checkout** below for the wizard flow.

Example pattern:
```tsx
const schema = z.object({ name: z.string().min(1) });
const { register, watch, formState: { errors } } = useForm({ resolver: zodResolver(schema) });
```

When adding dynamic fields, use `useFieldArray` to add/remove items (e.g., directors, shareholders in the incorporation wizard).

## File Structure

```
src/
  app/
    layout.tsx           # Root layout with fonts, navbar, footer, pt-[72px] for fixed navbar
    page.tsx             # Home (hero with contact form, services, how-it-works, testimonials)
    about/               # About page
    contact/             # Contact page
    services/            # Services listing (5 categories with expandable services)
    pricing/             # Pricing with jurisdiction selector (Federal/Ontario/BC)
    faq/                 # FAQ with category sidebar (accordion pattern)
    resources/           # Resource articles hub (stub for now)
    incorporate/         # 8-step incorporation wizard
      page.tsx           # Wizard with all 8 steps
      confirmation/page.tsx  # Confirmation after payment stub
  components/
    HeroContactForm.tsx      # Client form for home page hero
    layout/
      Navbar.tsx             # Fixed navbar with K logo
      Footer.tsx             # Footer with company links, contact, CTA
```

## Common Development Tasks

### Add a New Page

1. Create `src/app/page-name/page.tsx` as a server component
2. Use the existing page structure: hero, content sections, CTA footer
3. If the page needs interactive UI (forms, tabs, modals), extract those as client components

### Update Navigation

1. Edit `src/components/layout/Navbar.tsx` — update the `links` array
2. Edit `src/components/layout/Footer.tsx` — update the company links array
3. Keep tabs in this order: Services, Pricing, About, FAQ, Resources, Contact

### Add Form Validation

1. Create a Zod schema at the top of the component
2. Use `zodResolver(schema)` in `useForm()`
3. Access validation errors via `formState.errors`
4. For dynamic fields, wrap with `useFieldArray`

### Style with Tailwind

- Use the custom `navy-*`, `gold-*`, `cream-*` color tokens (defined in `tailwind.config.ts`)
- Responsive breakpoints: `sm:`, `md:`, `lg:`
- Fixed navbar is 72px (`h-[72px]`) — all pages include `pt-[72px]` in main content
- Use serif font with `font-serif` class (Playfair Display), body uses default sans

### Keep the NAICS list in step with Ontario (monthly rule)

The NAICS code a customer picks must be one the Ontario Business Registry accepts. Ontario has no list of its own: its form instructions send filers to Statistics Canada catalogue 12-501-X, so `src/lib/naics.ts` is generated from that catalogue's current edition and never hand-edited.

- **Every month** (owner's standing rule, 2026-11-29; the GitHub workflow `.github/workflows/naics-sync.yml` does this on the 1st and emails the repo owner if it fails): run `node scripts/sync-naics.mjs --check`. "In sync" means nothing to do.
- If it reports differences, run `node scripts/sync-naics.mjs` to rewrite the list, then `npx tsc --noEmit`, log the added / removed / renamed codes in progress.md, commit and push.
- If Statistics Canada has published a newer edition of catalogue 12-501-X (NAICS Canada 2027 is planned for January 2027), update `SOURCE_URL` and `EDITION` in the script and the "NAICS 2022" footer text in `NaicsCombobox.tsx`, then regenerate.
- To add a code by request: do not. If it is a real code it is already in the list; if it is missing, the list is out of date, so sync it.

## Key Constraints & Patterns

1. **Forms POST to API routes** — `/api/contact` for contact/hero, `/api/incorporate` for the wizard. Routes live in `src/app/api/*/route.ts`.
2. **Multi-step form navigation** — step state lives in `useState`, data is accumulated in a single object, validated at submit time
3. **Jurisdiction selection** — always Federal, Ontario, or BC (three supported jurisdictions)
4. **Postal codes** — Canadian format only (regex: `/^[A-Z]\d[A-Z] ?\d[A-Z]\d$/i`)
5. **Services page** — 5 categories with multiple services each; links pass jurisdiction/type as query params to `/incorporate`
6. **Payments** — Stripe Checkout (hosted). Never add card fields to the Korporex UI — Stripe's hosted page handles PCI. See **Payments — Stripe Checkout** section above.

## Content Guidelines

- **NOT a law firm** — Korporex is a document preparation and filing service. Never frame services as legal advice, legal consulting, or legal assistance. Banned phrases: "legal advice", "legal services", "legal consulting", "advisory", "lawyer", "attorney", "counsel"
- **What we ARE** — "online incorporation platform", "document preparation service", "filing service", "business registration platform"
- **Zero legal language** — never imply legal expertise or professional legal judgment
- **Focus on simplicity and speed** — "24 hours", "100% online", "no lawyer required" are key themes
- **Canadian context** — always reference Canadian jurisdictions, NUANS searches, corporate minute books, etc.
- **Tone** — professional but approachable; speak to entrepreneurs
- **Disclaimer** — footer includes: "Korporex is not a law firm and does not provide legal advice"

## Git & Deployment

- Branch: `main`
- Push to GitHub (`https://github.com/Hadri-Dev/KORPOREX.git`) → auto-deploys to Vercel
- Commit messages should clearly describe the change (e.g., "Add Resources page", "Fix Navbar tab order")
- No force-pushing to main
