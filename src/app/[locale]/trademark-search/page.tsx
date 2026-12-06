import ServiceContentSection from "@/components/ServiceContentSection";
import { content } from "@/lib/serviceContent/trademark-search";
import ServiceRelatedGuides from "@/components/ServiceRelatedGuides";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { buildAlternates, socialMeta } from "@/lib/seoMeta";
import type { Locale } from "@/i18n/routing";
import TrademarkSearchBody from "./TrademarkSearchBody";

type PageProps = { params: Promise<{ locale: string }> };

// The site-wide og-image.png advertises incorporation. Sharing this page with
// it reads as the wrong product, so this page ships its own 1200x630 card.
const OG_TRADEMARK = "/og-trademark-search.png";

function trademarkUrl(locale: string): string {
  return `https://korporex.ca${locale === "en" ? "" : `/${locale}`}/trademark-search`;
}

// Titles target the keyword cluster people actually search ("trademark search
// canada", "cipo trademark search"), not the internal product name on the Nuans
// fee schedule ("trademark report"), which has no Canadian search volume.
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const isFr = locale === "fr";
  const isEs = locale === "es";

  if (isFr) {
    const title = "Recherche de marques de commerce au Canada | Korporex";
    const description =
      "Recherche de marques canadiennes en ligne. Les marques enregistrées et en instance les plus proches de votre nom, dès 49 $ par nom, livrée en quelques heures.";
    return {
      title,
      description,
      alternates: buildAlternates("fr", "/trademark-search", true),
      ...socialMeta({ title, description, url: trademarkUrl("fr"), locale: locale as Locale, imagePath: OG_TRADEMARK }),
    };
  }
  if (isEs) {
    const title = "Búsqueda de marcas en Canadá | Korporex";
    const description =
      "Pida una búsqueda de marcas canadienses en línea. Las marcas registradas y en trámite más cercanas a su nombre, desde 49 $ por nombre, entregada en pocas horas.";
    return {
      title,
      description,
      alternates: buildAlternates("es", "/trademark-search", true),
      ...socialMeta({ title, description, url: trademarkUrl("es"), locale: locale as Locale, imagePath: OG_TRADEMARK }),
    };
  }
  const title = "Canadian Trademark Search Online | Korporex";
  const description =
    "Order a Canadian trademark search report online. The registered and pending marks closest to your proposed name, from $49 per name, emailed within hours.";
  return {
    title,
    description,
    alternates: buildAlternates("en", "/trademark-search", true),
    ...socialMeta({ title, description, url: trademarkUrl("en"), locale: "en", imagePath: OG_TRADEMARK }),
  };
}

export default async function TrademarkSearchPage({ params }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <>
      <TrademarkSearchBody />
      <ServiceContentSection locale={locale as Locale} path="/trademark-search" content={content} />
      <ServiceRelatedGuides locale={locale as Locale} path="/trademark-search" />
    </>
  );
}
