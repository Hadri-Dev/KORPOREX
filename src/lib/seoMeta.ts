import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { SITE_URL } from "@/app/[locale]/guides/articles";
import { OG_IMAGE_PATH, ORG_SHORT } from "@/lib/structuredData";

const DEFAULT_LOCALE = routing.defaultLocale;

// og:locale uses an underscore region tag. Spanish has no single country here,
// so es maps to the generic es_ES form most platforms accept.
const OG_LOCALE: Record<Locale, string> = {
  en: "en_CA",
  fr: "fr_CA",
  es: "es_ES",
};

// Builds Open Graph + Twitter card metadata for a page. Each page passes its own
// resolved title/description/url so the social preview matches the page (not a
// site-wide default). The image is the shared 1200x630 branded card; the
// metadataBase set in the root layout resolves the relative path to an absolute
// URL. `type` is "website" for normal pages, "article" for guide posts.
export function socialMeta(opts: {
  title: string;
  description: string;
  url: string;
  locale: Locale;
  type?: "website" | "article";
  /** Page-specific 1200x630 share card. Falls back to the site-wide image.
   *  Set it when the generic card would misrepresent the page — a trademark
   *  page sharing an incorporation picture reads as the wrong product. */
  imagePath?: string;
}): Pick<Metadata, "openGraph" | "twitter"> {
  const imagePath = opts.imagePath ?? OG_IMAGE_PATH;
  const image = { url: imagePath, width: 1200, height: 630, alt: opts.title };
  return {
    openGraph: {
      title: opts.title,
      description: opts.description,
      url: opts.url,
      siteName: ORG_SHORT,
      locale: OG_LOCALE[opts.locale],
      type: opts.type ?? "website",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: opts.title,
      description: opts.description,
      images: [imagePath],
    },
  };
}

// Absolute URL for a locale-less path, honoring next-intl's `as-needed`
// prefixing (English unprefixed; fr/es prefixed). `/` resolves to the origin.
export function localizedUrl(locale: Locale, path: string): string {
  const prefix = locale === DEFAULT_LOCALE ? "" : `/${locale}`;
  const clean = path === "/" ? "" : path;
  return `${SITE_URL}${prefix}${clean}` || SITE_URL;
}

// Locale-less paths whose page BODY is genuinely translated into every
// non-default locale — not just the title/description.
//
// Only these paths emit a self-referencing canonical plus a full hreflang
// cluster (and appear once per locale in the sitemap). Every other page still
// renders English copy under /fr and /es, so those URLs are byte-for-byte
// duplicates of the English page. Google flags them as "Duplicate without
// user-selected canonical" and ignores a self-canonical (the content is
// identical to the English URL), so we instead consolidate them to the English
// canonical and emit no hreflang. See `buildAlternates` and `sitemap.ts`.
//
// SELF-HEALING: when a page's fr/es body translation actually ships, add its
// path here. It then automatically switches to self-canonical + hreflang and
// gains its per-locale sitemap entries — no other file needs to change. (A page
// is "translated" when its body renders localized strings in every locale, i.e.
// it no longer shows English under /fr and /es.)
const BODY_TRANSLATED_PATHS = new Set<string>([
  "/", // home
  "/about",
  "/contact",
  "/faq",
  "/nuans", // order form + service copy are localized (NuansReportBody, serviceContent/nuans)
  "/trademark-search", // order form + service copy are localized (TrademarkSearchBody, serviceContent/trademark-search)
  "/services/sole-proprietorship", // order wizard + service copy are localized (SoleProprietorshipBody, serviceContent/sole-proprietorship)
  "/services/business-name", // order wizard + service copy are localized (BusinessNameBody, serviceContent/business-name)
  "/services/registered-office", // order wizard + service copy are localized (RegisteredOfficeBody, CorporationIdSection, serviceContent/registered-office)
  "/services/annual-return-on", // order wizard + service copy are localized (AnnualReturnOnBody, CurrentPeopleSection, serviceContent/annual-return-on)
  "/services/annual-return-federal", // order wizard + service copy are localized (AnnualReturnFederalBody, CurrentPeopleSection, serviceContent/annual-return-federal)
  "/services/annual-resolution-on", // order wizard + service copy are localized (AnnualResolutionWizard, serviceContent/annual-resolution-on)
  "/services/annual-resolution-federal", // order wizard + service copy are localized (AnnualResolutionWizard, serviceContent/annual-resolution-federal)
  "/services/corporation-profile-report", // order wizard + service copy are localized (CorporationProfileReportBody, serviceContent/corporation-profile-report)
  "/services/notice-of-change", // order wizard + service copy are localized (NoticeOfChangeBody, serviceContent/notice-of-change)
  "/services/initial-return-on", // order wizard + service copy are localized (InitialReturnOnBody, serviceContent/initial-return-on)
  "/services/change-address", // order wizard + service copy are localized (ChangeAddressBody, serviceContent/change-address)
  "/services/change-director", // order wizard + service copy are localized
  "/services/change-shareholder", // order wizard + service copy are localized
  "/services/articles-amendment", // order wizard + service copy are localized
  "/services/change-name", // order wizard + service copy are localized
  "/services/business-number", // order wizard + service copy are localized
  "/services/amalgamation", // order wizard + service copy are localized
  "/services/continuance", // order wizard + service copy are localized
  "/services/dissolve-business", // order wizard + service copy are localized
  "/services/extra-provincial", // order wizard + service copy are localized
  "/services/revive-business", // order wizard + service copy are localized
  "/services/initial-minute-book", // order wizard + service copy are localized
  "/services", // services index is localized (COPY in services/page.tsx)
  "/legal-consultation", // form is localized (LegalConsultationBody)
  "/incorporate", // order wizard + service copy are localized (IncorporateBody, incorporateCopy, CorporationNameSection, serviceContent/incorporate)
  "/cost-to-incorporate-canada", // calculator body is localized (CostCalculatorBody, costCopy)
  "/guides", // guides index (individual articles are handled per-locale in sitemap.ts)
]);

// Whether a locale-less path's page body is fully translated. `""` (used by the
// sitemap for home) and `"/"` (used by metadata) are treated as the same path.
export function isBodyTranslated(path: string): boolean {
  return BODY_TRANSLATED_PATHS.has(path === "" ? "/" : path);
}

// Builds canonical + hreflang alternates for `path`, honoring whether the page
// body is genuinely translated:
//   • translated  → self-referencing canonical + full hreflang cluster.
//   • English-only → the non-default locales are duplicates of the English page,
//     so every locale's canonical points at the English URL and no hreflang is
//     emitted (a single-language page does not need hreflang). This is what
//     prevents the "Duplicate without user-selected canonical" report.
export function buildAlternates(
  locale: Locale,
  path: string,
  bodyTranslated: boolean,
): NonNullable<Metadata["alternates"]> {
  if (!bodyTranslated) {
    return { canonical: localizedUrl(DEFAULT_LOCALE, path) };
  }
  const languages: Record<string, string> = {};
  for (const l of routing.locales) {
    languages[l] = localizedUrl(l, path);
  }
  languages["x-default"] = localizedUrl(DEFAULT_LOCALE, path);
  return { canonical: localizedUrl(locale, path), languages };
}

// Builds a page's metadata (unique localized title + description + canonical +
// hreflang alternates) from the `seo` message namespace. `key` selects the
// entry (`seo.<key>.title` / `seo.<key>.description`); `path` is the
// locale-less URL used for the canonical and language alternates.
//
// This is the single source of duplicate-title prevention: every page that
// would otherwise inherit the site-wide default title in [locale]/layout.tsx
// must export a `generateMetadata` that calls this. The localized title and
// description are kept in every locale (good for a visitor who lands on the
// page directly); only the canonical/hreflang signals change when a page's body
// is not yet translated — see `BODY_TRANSLATED_KEYS` / `buildAlternates`.
export async function buildSeoMetadata(
  locale: Locale,
  key: string,
  path: string,
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "seo" });
  const title = t(`${key}.title`);
  const description = t(`${key}.description`);
  return {
    title,
    description,
    alternates: buildAlternates(locale, path, isBodyTranslated(path)),
    ...socialMeta({ title, description, url: localizedUrl(locale, path), locale }),
  };
}
