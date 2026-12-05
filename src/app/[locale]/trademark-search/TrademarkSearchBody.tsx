"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Link as LocaleLink } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { useForm, useFieldArray, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2, HelpCircle, ShieldCheck, Mail, Clock, FileCheck, ArrowDown, Building2, LogOut } from "lucide-react";
import {
  trademarkSearchRequestSchema,
  type TrademarkSearchRequest,
  type TrademarkReportType,
  TRADEMARK_REPORT_TYPES,
  TRADEMARK_SEARCH,
  trademarkSubtotal,
  trademarkTax,
  rowPrice,
} from "@/lib/trademarkSearch";
import { Field, iCls, sCls } from "@/components/wizard/WizardUI";
import AddressFields from "@/components/wizard/AddressFields";

const emptyAddress = { street: "", city: "", region: "", postalCode: "", country: "CA" };

// The combined inquiry is the default: it is the cheaper of the two portal
// products and the one that suits a name being cleared for both a brand and a
// corporate filing. The 80-citation report is the deliberate upgrade.
const initialRow = {
  proposedName: "",
  distinctiveTerm: "",
  reportType: "trademark_company" as TrademarkReportType,
};

type Lang = "en" | "fr" | "es";

// The two products are named as the Nuans portal names them, so what the
// customer buys matches what the operator orders. Only the trailing
// clarification is translated.
const REPORT_TYPE_LABELS: Record<Lang, Record<TrademarkReportType, string>> = {
  en: {
    trademark_company: "Trademark and Company Name Inquiry",
    trademark_80: "Trademark (80 citations)",
  },
  fr: {
    trademark_company: "Marque + recherche de dénomination",
    trademark_80: "Marque (80 citations)",
  },
  es: {
    trademark_company: "Marca + consulta de nombre societario",
    trademark_80: "Marca (80 citas)",
  },
};

const COPY = {
  en: {
    h1: "Canadian Trademark Search Report",
    intro:
      "A trademark search report compares a proposed name against registered and pending Canadian trademarks and lists the closest matches, with the citation details you need to judge the risk. A NUANS corporate name search does not do this: it tells you whether a corporate name is available to register, not whether using it would run into someone else's trademark. We run the search through our Nuans membership and email you a PDF within a few hours.",
    perMark: "+ HST per name",
    perMarkDeep: "The deeper 80-citation report is {deep} per name.",
    noAccount: "No account or membership. Several names per order, ideal for law firms and accountants.",
    start: "Start your order",
    trust: ["Registered and pending marks", "Citation details on every match", "Delivered within a few hours", "PDF emailed to you"],
    guideH2: "What this report covers",
    guideIntro:
      "Both reports search the Canadian trademarks database for marks that are identical or confusingly similar to the name you enter, and return the closest matches with their owner, status and filing details. They differ in depth and in whether corporate names are included. Pick one per name, and you can mix both in a single order.",
    tmH3: "Trademark and Company Name Inquiry — $49",
    tmBody:
      "Six pages: a four-page trademark section plus two pages of corporate and business names. The right choice when the name will be both your brand and your corporate name, so one report covers both.",
    combinedH3: "Trademark (80 citations) — $79",
    combinedBody:
      "The thorough option: the 80 closest registered and pending Canadian trademarks, trademarks only. Choose this when the name matters enough to invest in, or when a lawyer needs the full citation list behind a clearance decision.",
    notTmH3: "What this is not",
    notTmBody:
      "This is a search report, not a trademark clearance opinion and not a trademark application. It does not tell you whether a mark is registrable, whether use would infringe, or whether you should file. Those are regulated trademark agent services. A lawyer or registered trademark agent reads the report and advises; we produce the report.",
    marksH2: "Names to search",
    marksBody:
      "List one proposed name per row and pick the report you want for it. Each name gets its own report, and all the results arrive together in a single PDF sent straight to your inbox.",
    colName: "Proposed Name",
    colTerm: "Distinctive Term",
    colReport: "Report Type",
    termHelp:
      "Optional. The distinctive element is the unique part of the name (for example, in 'Maple Ridge Logistics Inc.' it is 'Maple Ridge'). Leave it blank and we will derive it from the name you enter.",
    remove: "Remove row",
    nameN: "Name",
    labelName: "Proposed name",
    labelTerm: "Distinctive term",
    phName: "e.g. Maple Ridge Logistics Inc.",
    phTerm: "e.g. Maple Ridge",
    add: "Add another name",
    max: "Maximum of 10 names per order.",
    contactH2: "Contact information",
    contactBody: "The PDF report is emailed to the address below within a few hours of payment.",
    first: "First name *",
    last: "Last name *",
    email: "Email *",
    phone: "Phone *",
    role: "Your role",
    roleHint: "Optional. For example: founder, lawyer, law clerk, accountant.",
    billingH2: "Billing",
    billingBody: "Tax is calculated based on the billing province.",
    billingName: "Billing name *",
    billingNameHint: "Name on the credit or debit card.",
    billingAddr: "Billing address",
    summary: "Order summary",
    lineCombined: "Trademark + Company Name",
    lineDeep: "Trademark (80 citations)",
    subtotal: "Subtotal",
    tax: "Tax",
    yourProvince: "your province",
    total: "Total (CAD)",
    submitting: "Redirecting to Stripe…",
    submit: "Continue to Payment",
    stripe:
      "Payment is processed securely by Stripe. Card details never touch our server. After payment you'll receive a Stripe receipt and the PDF report by email within a few hours.",
    notAdviceLead: "Not legal advice.",
    notAdvice:
      "A trademark search report is a database search, not an opinion on registrability, infringement or likelihood of confusion. Korporex is a document preparation and filing service, not a law firm and not a registered trademark agent. Have a lawyer or trademark agent review the report before you rely on it.",
    failed: "Submission failed.",
    alsoNuansLead: "Filing a corporation too?",
    alsoNuans: "A NUANS report is what Ontario, Alberta and New Brunswick require to incorporate a named corporation.",
    alsoNuansCta: "Order a NUANS report",
  },
  fr: {
    h1: "Rapport de recherche de marques de commerce",
    intro:
      "Un rapport de recherche de marques compare un nom proposé aux marques de commerce canadiennes enregistrées et en instance, et présente les correspondances les plus proches avec les détails de citation nécessaires pour évaluer le risque. Une recherche de dénomination NUANS ne fait pas cela : elle indique si une dénomination sociale peut être enregistrée, et non si son emploi entrerait en conflit avec la marque d'un tiers. Nous effectuons la recherche grâce à notre adhésion à Nuans et vous envoyons un PDF par courriel en quelques heures.",
    perMark: "+ TVH par nom",
    perMarkDeep: "Le rapport approfondi de 80 citations est à {deep} par nom.",
    noAccount: "Sans compte ni adhésion. Plusieurs noms par commande, idéal pour les cabinets d'avocats et les comptables.",
    start: "Commencer ma commande",
    trust: ["Marques enregistrées et en instance", "Détails de citation pour chaque correspondance", "Livré en quelques heures", "PDF envoyé par courriel"],
    guideH2: "Ce que couvre ce rapport",
    guideIntro:
      "Les deux rapports interrogent la base de données canadienne des marques pour repérer les marques identiques ou portant à confusion avec le nom que vous inscrivez, et renvoient les correspondances les plus proches avec leur titulaire, leur statut et leurs données de dépôt. Ils diffèrent par leur profondeur et par l'inclusion ou non des dénominations sociales. Choisissez-en un par nom; vous pouvez combiner les deux dans une même commande.",
    tmH3: "Marque + recherche de dénomination — 49 $",
    tmBody:
      "Six pages : une section de quatre pages sur les marques, plus deux pages de dénominations sociales et de noms commerciaux. Le bon choix lorsque le nom sera à la fois votre marque et votre dénomination sociale : un seul rapport couvre les deux.",
    combinedH3: "Marque (80 citations) — 79 $",
    combinedBody:
      "L'option approfondie : les 80 marques canadiennes enregistrées et en instance les plus proches, marques seulement. Choisissez-la lorsque le nom mérite un investissement, ou lorsqu'un avocat a besoin de la liste complète des citations pour fonder sa décision.",
    notTmH3: "Ce que ce rapport n'est pas",
    notTmBody:
      "Il s'agit d'un rapport de recherche, et non d'un avis de disponibilité ni d'une demande d'enregistrement. Il n'indique pas si une marque est enregistrable, si son emploi constituerait une contrefaçon, ni si vous devriez déposer une demande. Ces services relèvent des agents de marques de commerce réglementés. Un avocat ou un agent de marques inscrit lit le rapport et conseille; nous produisons le rapport.",
    marksH2: "Noms à rechercher",
    marksBody:
      "Inscrivez un nom proposé par ligne et choisissez le rapport voulu pour chacun. Chaque nom obtient son propre rapport, et tous les résultats vous parviennent ensemble dans un seul PDF.",
    colName: "Nom proposé",
    colTerm: "Élément distinctif",
    colReport: "Type de rapport",
    termHelp:
      "Facultatif. L'élément distinctif est la partie unique du nom (par exemple, dans « Logistique Maple Ridge Inc. », c'est « Maple Ridge »). Laissez le champ vide et nous le déduirons du nom inscrit.",
    remove: "Retirer la ligne",
    nameN: "Nom",
    labelName: "Nom proposé",
    labelTerm: "Élément distinctif",
    phName: "ex. Logistique Maple Ridge Inc.",
    phTerm: "ex. Maple Ridge",
    add: "Ajouter un autre nom",
    max: "Maximum de 10 noms par commande.",
    contactH2: "Coordonnées",
    contactBody: "Le rapport PDF est envoyé à l'adresse ci-dessous dans les quelques heures suivant le paiement.",
    first: "Prénom *",
    last: "Nom de famille *",
    email: "Courriel *",
    phone: "Téléphone *",
    role: "Votre rôle",
    roleHint: "Facultatif. Par exemple : fondateur, avocat, technicien juridique, comptable.",
    billingH2: "Facturation",
    billingBody: "La taxe est calculée selon la province de facturation.",
    billingName: "Nom de facturation *",
    billingNameHint: "Nom figurant sur la carte de crédit ou de débit.",
    billingAddr: "Adresse de facturation",
    summary: "Résumé de la commande",
    lineCombined: "Marque + dénomination",
    lineDeep: "Marque (80 citations)",
    subtotal: "Sous-total",
    tax: "Taxe",
    yourProvince: "votre province",
    total: "Total (CAD)",
    submitting: "Redirection vers Stripe…",
    submit: "Passer au paiement",
    stripe:
      "Le paiement est traité en toute sécurité par Stripe. Les données de carte ne transitent jamais par notre serveur. Après le paiement, vous recevrez un reçu Stripe et le rapport PDF par courriel en quelques heures.",
    notAdviceLead: "Ceci n'est pas un avis juridique.",
    notAdvice:
      "Un rapport de recherche de marques est une recherche dans une base de données, et non un avis sur l'enregistrabilité, la contrefaçon ou le risque de confusion. Korporex est un service de préparation et de dépôt de documents, et non un cabinet d'avocats ni un agent de marques inscrit. Faites examiner le rapport par un avocat ou un agent de marques avant de vous y fier.",
    failed: "L'envoi a échoué.",
    alsoNuansLead: "Vous constituez aussi une société?",
    alsoNuans: "L'Ontario, l'Alberta et le Nouveau-Brunswick exigent un rapport NUANS pour constituer une société nominative.",
    alsoNuansCta: "Commander un rapport NUANS",
  },
  es: {
    h1: "Informe de búsqueda de marcas en Canadá",
    intro:
      "Un informe de búsqueda de marcas compara un nombre propuesto con las marcas canadienses registradas y en trámite, y enumera las coincidencias más cercanas con los datos de citación necesarios para valorar el riesgo. Una búsqueda de nombre NUANS no hace esto: indica si un nombre societario puede registrarse, no si su uso chocaría con la marca de un tercero. Realizamos la búsqueda mediante nuestra membresía de Nuans y le enviamos un PDF por correo en pocas horas.",
    perMark: "+ HST por nombre",
    perMarkDeep: "El informe ampliado de 80 citas cuesta {deep} por nombre.",
    noAccount: "Sin cuenta ni membresía. Varios nombres por pedido, ideal para despachos de abogados y contadores.",
    start: "Empezar mi pedido",
    trust: ["Marcas registradas y en trámite", "Datos de citación en cada coincidencia", "Entrega en pocas horas", "PDF enviado por correo"],
    guideH2: "Qué cubre este informe",
    guideIntro:
      "Ambos informes consultan la base de datos canadiense de marcas en busca de marcas idénticas o confusamente similares al nombre que indique, y devuelven las coincidencias más cercanas con su titular, estado y datos de presentación. Se diferencian en la profundidad y en si incluyen nombres societarios. Elija uno por nombre; puede combinar ambos en un mismo pedido.",
    tmH3: "Marca + consulta de nombre societario — 49 $",
    tmBody:
      "Seis páginas: una sección de cuatro páginas sobre marcas, más dos páginas de nombres societarios y comerciales. La opción adecuada cuando el nombre será tanto su marca como su nombre societario: un solo informe cubre ambos.",
    combinedH3: "Marca (80 citas) — 79 $",
    combinedBody:
      "La opción exhaustiva: las 80 marcas canadienses registradas y en trámite más cercanas, solo marcas. Elíjala cuando el nombre merezca una inversión, o cuando un abogado necesite la lista completa de citas para fundamentar su decisión.",
    notTmH3: "Qué no es este informe",
    notTmBody:
      "Es un informe de búsqueda, no una opinión de disponibilidad ni una solicitud de registro. No indica si una marca es registrable, si su uso constituiría infracción, ni si debería presentar una solicitud. Esos son servicios de agentes de marcas regulados. Un abogado o agente de marcas inscrito lee el informe y asesora; nosotros producimos el informe.",
    marksH2: "Nombres a buscar",
    marksBody:
      "Indique un nombre propuesto por fila y elija el informe que quiere para cada uno. Cada nombre recibe su propio informe, y todos los resultados llegan juntos en un solo PDF enviado a su correo.",
    colName: "Nombre propuesto",
    colTerm: "Elemento distintivo",
    colReport: "Tipo de informe",
    termHelp:
      "Opcional. El elemento distintivo es la parte única del nombre (por ejemplo, en 'Maple Ridge Logistics Inc.' es 'Maple Ridge'). Déjelo en blanco y lo deduciremos del nombre que escriba.",
    remove: "Quitar fila",
    nameN: "Nombre",
    labelName: "Nombre propuesto",
    labelTerm: "Elemento distintivo",
    phName: "p. ej. Maple Ridge Logistics Inc.",
    phTerm: "p. ej. Maple Ridge",
    add: "Añadir otro nombre",
    max: "Máximo de 10 nombres por pedido.",
    contactH2: "Datos de contacto",
    contactBody: "El informe en PDF se envía a la dirección indicada en pocas horas tras el pago.",
    first: "Nombre *",
    last: "Apellido *",
    email: "Correo electrónico *",
    phone: "Teléfono *",
    role: "Su función",
    roleHint: "Opcional. Por ejemplo: fundador, abogado, asistente jurídico, contador.",
    billingH2: "Facturación",
    billingBody: "El impuesto se calcula según la provincia de facturación.",
    billingName: "Nombre de facturación *",
    billingNameHint: "Nombre que figura en la tarjeta de crédito o débito.",
    billingAddr: "Dirección de facturación",
    summary: "Resumen del pedido",
    lineCombined: "Marca + nombre societario",
    lineDeep: "Marca (80 citas)",
    subtotal: "Subtotal",
    tax: "Impuesto",
    yourProvince: "su provincia",
    total: "Total (CAD)",
    submitting: "Redirigiendo a Stripe…",
    submit: "Continuar al pago",
    stripe:
      "El pago se procesa de forma segura con Stripe. Los datos de la tarjeta nunca pasan por nuestro servidor. Tras el pago recibirá un recibo de Stripe y el informe en PDF por correo en pocas horas.",
    notAdviceLead: "No es asesoramiento legal.",
    notAdvice:
      "Un informe de búsqueda de marcas es una búsqueda en una base de datos, no una opinión sobre registrabilidad, infracción o riesgo de confusión. Korporex es un servicio de preparación y presentación de documentos, no un despacho de abogados ni un agente de marcas inscrito. Haga revisar el informe por un abogado o agente de marcas antes de confiar en él.",
    failed: "No se pudo enviar.",
    alsoNuansLead: "¿También va a constituir una sociedad?",
    alsoNuans: "Ontario, Alberta y Nuevo Brunswick exigen un informe NUANS para constituir una sociedad con nombre.",
    alsoNuansCta: "Pedir un informe NUANS",
  },
} as const;

export default function TrademarkSearchBody() {
  const locale = useLocale();
  const lang: Lang = locale === "fr" || locale === "es" ? locale : "en";
  const t = COPY[lang];
  const reportTypeLabel = (value: TrademarkReportType) => REPORT_TYPE_LABELS[lang][value];

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [businessSession, setBusinessSession] = useState<{ companyName: string; status: string } | null>(
    null,
  );
  useEffect(() => {
    fetch("/api/business/me")
      .then((r) => r.json())
      .then((data) => {
        if (data.signedIn) setBusinessSession({ companyName: data.companyName, status: data.status });
      })
      .catch(() => {});
  }, []);
  const canOrderOnAccount = businessSession?.status === "active";

  async function switchToGuestCheckout() {
    await fetch("/api/business/logout", { method: "POST" });
    setBusinessSession(null);
  }

  const form = useForm<TrademarkSearchRequest>({
    resolver: zodResolver(trademarkSearchRequestSchema),
    mode: "onTouched",
    defaultValues: {
      rows: [{ ...initialRow }],
      contact: {
        contactFirstName: "",
        contactLastName: "",
        contactEmail: "",
        contactPhone: "",
        contactRole: "",
      },
      billingName: "",
      billingAddress: { ...emptyAddress },
    },
  });

  const {
    handleSubmit,
    register,
    watch,
    control,
    formState: { errors },
  } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "rows" });

  async function onSubmit(data: TrademarkSearchRequest) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/trademark-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok || !json.url) throw new Error(json.error ?? t.failed);
      window.location.href = json.url;
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t.failed);
      setSubmitting(false);
    }
  }

  const region = watch("billingAddress.region") || "";
  const country = watch("billingAddress.country") || "CA";
  // Watching `rows` keeps the summary live as scopes change, since each row's
  // price depends on its own scope rather than a single flat per-row fee.
  const watchedRows = watch("rows") ?? [];
  const { rate: taxRate, region: taxRegion } = trademarkTax(country, region);
  const combinedCount = watchedRows.filter((r) => r?.reportType === "trademark_company").length;
  const deepCount = watchedRows.filter((r) => r?.reportType === "trademark_80").length;
  const subtotal = trademarkSubtotal(
    watchedRows
      .filter((r) => r?.reportType)
      .map((r) => ({ reportType: r.reportType as TrademarkReportType })),
  );
  const tax = Math.round(subtotal * taxRate * 100) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;
  const trustIcons = [ShieldCheck, FileCheck, Clock, Mail];

  return (
    <FormProvider {...form}>
      {/* Hero */}
      <section className="bg-navy-900 text-white py-8 px-6">
        <div className="max-w-4xl mx-auto">
          <h1 className="font-serif text-3xl md:text-4xl font-bold leading-tight mb-5">{t.h1}</h1>
          <p className="text-lg text-gray-300 leading-relaxed max-w-3xl">{t.intro}</p>
          <div className="mt-8 flex items-baseline gap-3">
            <span className="font-serif text-3xl md:text-4xl font-bold text-gold-500">
              ${TRADEMARK_SEARCH.basePrice.toFixed(2)}
            </span>
            <span className="text-sm text-gray-300">{t.perMark}</span>
          </div>
          <p className="mt-2 text-sm text-gray-300">
            {t.perMarkDeep.replace("{deep}", `$${TRADEMARK_SEARCH.deepPrice}`)}
          </p>
          <p className="mt-2 text-sm text-gray-300">{t.noAccount}</p>

          {businessSession ? (
            <div className="mt-4 inline-flex flex-wrap items-center gap-3 rounded-md border border-gold-500/40 bg-white/5 px-4 py-2.5 text-sm">
              <Building2 size={15} className="text-gold-500 shrink-0" />
              {canOrderOnAccount ? (
                <span>
                  Signed in as <strong className="text-gold-500">{businessSession.companyName}</strong>
                   — orders bill to this account monthly.
                </span>
              ) : (
                <span>
                  Signed in as <strong className="text-gold-500">{businessSession.companyName}</strong>
                   — this account is {businessSession.status === "past_due" ? "past due" : "suspended"}{" "}
                  from new credit orders. You can still order below as a paying guest.
                </span>
              )}
              <button
                type="button"
                onClick={switchToGuestCheckout}
                className="inline-flex items-center gap-1 text-xs text-gray-300 underline hover:text-white"
              >
                <LogOut size={12} /> Sign out
              </button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-gray-300">
              Ordering regularly?{" "}
              <Link href="/business/signup" className="text-gold-500 underline hover:text-gold-400">
                Create a business account
              </Link>{" "}
              to skip checkout and get one invoice a month, or{" "}
              <Link href="/business/login" className="text-gold-500 underline hover:text-gold-400">
                sign in
              </Link>
              .
            </p>
          )}

          <a
            href="#order"
            className="mt-6 inline-flex items-center gap-2 bg-gold-500 text-navy-900 font-semibold py-3 px-6 text-sm tracking-wide hover:bg-gold-400 transition-colors"
          >
            {t.start} <ArrowDown size={16} />
          </a>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm text-gray-300">
            {t.trust.map((label, i) => {
              const Icon = trustIcons[i];
              return (
                <span key={label} className="flex items-center gap-2">
                  <Icon size={16} className="text-gold-500" />
                  {label}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* Guidance */}
      <section className="bg-cream-50 border-b border-gray-100 py-12 px-6">
        <div className="max-w-4xl mx-auto">
          <h2 className="font-serif text-2xl font-bold text-navy-900 mb-6">{t.guideH2}</h2>
          <p className="text-sm text-gray-700 leading-relaxed mb-6">{t.guideIntro}</p>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-white border border-gray-200 rounded-md p-5">
              <h3 className="font-serif text-base font-bold text-navy-900 mb-2">{t.tmH3}</h3>
              <p className="text-sm text-gray-700 leading-relaxed">{t.tmBody}</p>
            </div>
            <div className="bg-white border border-gray-200 rounded-md p-5">
              <h3 className="font-serif text-base font-bold text-navy-900 mb-2">{t.combinedH3}</h3>
              <p className="text-sm text-gray-700 leading-relaxed">{t.combinedBody}</p>
            </div>
          </div>
          {/* The scope limit is the most important thing a buyer can misread, so
              it gets its own full-width amber callout rather than a third card. */}
          <div className="mt-5 bg-white border border-gray-200 border-l-4 border-l-gold-500 rounded-md p-5">
            <h3 className="font-serif text-base font-bold text-navy-900 mb-2">{t.notTmH3}</h3>
            <p className="text-sm text-gray-700 leading-relaxed">{t.notTmBody}</p>
          </div>
        </div>
      </section>

      {/* Form */}
      <section className="bg-white py-12 px-6">
        <div className="max-w-4xl mx-auto">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-12">
            {/* ── Marks table ────────────────────────────────────────────── */}
            <div
              id="order"
              className="scroll-mt-24 relative bg-cream-50 border border-gray-200 border-l-4 border-l-gold-500 rounded-lg shadow-sm p-5 md:p-8"
            >
              <h2 className="font-serif text-2xl md:text-3xl font-bold text-navy-900 mb-2">{t.marksH2}</h2>
              <p className="text-sm text-gray-600 mb-6 leading-relaxed">{t.marksBody}</p>

              <div className="border border-gray-200 rounded-md overflow-hidden bg-white">
                {/* Column headers (md+ only) */}
                <div className="hidden md:grid grid-cols-[1.4fr_1.5fr_1.5fr_44px] gap-3 bg-navy-900 px-4 py-3 text-xs font-bold tracking-[0.08em] uppercase text-white">
                  <div>
                    {t.colName}
                    <span className="text-red-500 ml-0.5">*</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span>{t.colTerm}</span>
                    <span title={t.termHelp} className="cursor-help text-gray-400">
                      <HelpCircle size={13} />
                    </span>
                  </div>
                  <div>
                    {t.colReport}
                    <span className="text-red-500 ml-0.5">*</span>
                  </div>
                  <div className="sr-only">{t.remove}</div>
                </div>

                {fields.map((field, i) => {
                  const rowErr = errors.rows?.[i];
                  return (
                    <div
                      key={field.id}
                      className="grid grid-cols-1 md:grid-cols-[1.4fr_1.5fr_1.5fr_44px] gap-x-3 gap-y-3 px-4 py-4 md:py-3 border-t border-gray-100 md:items-start first:border-t-0 md:first:border-t"
                    >
                      {/* Row label on mobile only */}
                      <div className="md:hidden flex items-center justify-between -mb-1">
                        <span className="text-xs font-bold tracking-[0.08em] uppercase text-navy-900">
                          {t.nameN} #{i + 1}
                        </span>
                      </div>

                      {/* Proposed corporate name */}
                      <div>
                        <label className="md:hidden block text-xs font-semibold text-gray-600 mb-1">
                          {t.labelName}
                          <span className="text-red-500 ml-0.5">*</span>
                        </label>
                        <input
                          type="text"
                          {...register(`rows.${i}.proposedName`)}
                          className={iCls}
                          placeholder={t.phName}
                        />
                        {rowErr?.proposedName?.message && (
                          <p className="text-xs text-red-500 mt-1">{rowErr.proposedName.message}</p>
                        )}
                      </div>

                      {/* Distinctive term */}
                      <div>
                        <label className="md:hidden block text-xs font-semibold text-gray-600 mb-1">
                          {t.labelTerm}
                        </label>
                        <input
                          type="text"
                          {...register(`rows.${i}.distinctiveTerm`)}
                          className={iCls}
                          placeholder={t.phTerm}
                        />
                        {rowErr?.distinctiveTerm?.message && (
                          <p className="text-xs text-red-500 mt-1">{rowErr.distinctiveTerm.message}</p>
                        )}
                      </div>

                      {/* Report type */}
                      <div>
                        <label className="md:hidden block text-xs font-semibold text-gray-600 mb-1">
                          {t.colReport}
                          <span className="text-red-500 ml-0.5">*</span>
                        </label>
                        <select {...register(`rows.${i}.reportType`)} className={sCls}>
                          {TRADEMARK_REPORT_TYPES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {reportTypeLabel(s.value)} — ${rowPrice(s.value).toFixed(2)}
                            </option>
                          ))}
                        </select>
                        {rowErr?.reportType?.message && (
                          <p className="text-xs text-red-500 mt-1">{rowErr.reportType.message}</p>
                        )}
                      </div>

                      {/* Remove-row button */}
                      <div className="flex md:block justify-end">
                        <button
                          type="button"
                          onClick={() => remove(i)}
                          disabled={fields.length === 1}
                          aria-label={`${t.remove} ${i + 1}`}
                          className="md:self-center text-gray-400 hover:text-red-600 transition-colors disabled:opacity-30 disabled:hover:text-gray-400 disabled:cursor-not-allowed p-2"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {typeof errors.rows?.message === "string" && (
                <p className="text-xs text-red-500 mt-3">{errors.rows.message}</p>
              )}

              <button
                type="button"
                onClick={() => append({ ...initialRow })}
                disabled={fields.length >= 10}
                className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-navy-900 bg-white border-2 border-dashed border-navy-900/30 hover:border-gold-500 hover:text-gold-600 hover:bg-gold-500/5 transition-colors px-5 py-3 rounded-md disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus size={16} /> {t.add}
              </button>
              {fields.length >= 10 && <p className="text-xs text-gray-500 mt-2">{t.max}</p>}
            </div>

            {/* ── Contact ────────────────────────────────────────────────── */}
            <div className="border-t border-gray-100 pt-10">
              <h2 className="font-serif text-2xl font-bold text-navy-900 mb-2">{t.contactH2}</h2>
              <p className="text-sm text-gray-500 mb-6">{t.contactBody}</p>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label={t.first} error={errors.contact?.contactFirstName?.message}>
                  <input type="text" {...register("contact.contactFirstName")} className={iCls} />
                </Field>
                <Field label={t.last} error={errors.contact?.contactLastName?.message}>
                  <input type="text" {...register("contact.contactLastName")} className={iCls} />
                </Field>
                <Field label={t.email} error={errors.contact?.contactEmail?.message}>
                  <input type="email" autoComplete="email" {...register("contact.contactEmail")} className={iCls} />
                </Field>
                <Field label={t.phone} error={errors.contact?.contactPhone?.message}>
                  <input type="tel" autoComplete="tel" {...register("contact.contactPhone")} className={iCls} />
                </Field>
                <Field label={t.role} error={errors.contact?.contactRole?.message} hint={t.roleHint}>
                  <input type="text" {...register("contact.contactRole")} className={iCls} />
                </Field>
              </div>
            </div>

            {/* ── Billing ────────────────────────────────────────────────── */}
            <div className="border-t border-gray-100 pt-10">
              <h2 className="font-serif text-2xl font-bold text-navy-900 mb-2">{t.billingH2}</h2>
              <p className="text-sm text-gray-500 mb-6">{t.billingBody}</p>
              <Field label={t.billingName} error={errors.billingName?.message} hint={t.billingNameHint}>
                <input type="text" {...register("billingName")} className={iCls} />
              </Field>
              <div className="mt-4">
                <p className="text-xs font-bold tracking-[0.1em] uppercase text-black mb-2">
                  {t.billingAddr} <span className="text-red-500">*</span>
                </p>
                <AddressFields name="billingAddress" errors={errors.billingAddress} canadaOnly={false} />
              </div>
            </div>

            {/* ── Summary + submit ───────────────────────────────────────── */}
            <div className="border-t border-gray-100 pt-10">
              <div className="border border-gray-200 rounded-lg bg-cream-50 p-5">
                <p className="text-xs font-bold tracking-[0.1em] uppercase text-navy-900 mb-3">{t.summary}</p>
                <div className="space-y-1.5 text-sm">
                  {combinedCount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-700">
                        {t.lineCombined} ({combinedCount} × ${TRADEMARK_SEARCH.basePrice.toFixed(2)})
                      </span>
                      <span className="text-gray-900">
                        ${(combinedCount * TRADEMARK_SEARCH.basePrice).toFixed(2)}
                      </span>
                    </div>
                  )}
                  {deepCount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-700">
                        {t.lineDeep} ({deepCount} × ${TRADEMARK_SEARCH.deepPrice.toFixed(2)})
                      </span>
                      <span className="text-gray-900">
                        ${(deepCount * TRADEMARK_SEARCH.deepPrice).toFixed(2)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-gray-500 text-xs pt-1">
                    <span>{t.subtotal}</span>
                    <span>${subtotal.toFixed(2)}</span>
                  </div>
                  {tax > 0 && (
                    <div className="flex justify-between text-gray-500 text-xs">
                      <span>
                        {t.tax} ({(taxRate * 100).toFixed(taxRate === 0.14975 ? 3 : 0)}% · {taxRegion || t.yourProvince})
                      </span>
                      <span>${tax.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="border-t border-gray-200 pt-2 mt-2 flex justify-between font-semibold">
                    <span className="text-navy-900">{t.total}</span>
                    <span className="text-navy-900">${total.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {submitError && (
                <div className="mt-4 border border-red-200 bg-red-50 text-red-900 text-sm rounded-md p-3">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full md:w-auto md:px-12 mt-6 inline-flex items-center justify-center gap-2 bg-navy-900 text-white font-medium py-3.5 px-8 text-sm tracking-wide hover:bg-navy-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {submitting
                  ? canOrderOnAccount
                    ? "Submitting…"
                    : t.submitting
                  : canOrderOnAccount
                    ? `Submit order — bill ${businessSession?.companyName}`
                    : t.submit}
              </button>
              <p className="text-xs text-gray-500 mt-3 max-w-md">
                {canOrderOnAccount
                  ? "This order skips checkout entirely and bills to your account's monthly invoice, charged to the card on file."
                  : t.stripe}
              </p>
              <p className="text-xs text-gray-500 mt-2 max-w-md">
                <strong className="text-navy-900">{t.notAdviceLead}</strong> {t.notAdvice}
              </p>
            </div>
          </form>

          {/* Cross-sell to the NUANS report: the two searches answer different
              questions, and a buyer here often needs both. */}
          <div className="mt-12 border-t border-gray-100 pt-8">
            <p className="text-sm text-gray-700 leading-relaxed">
              <strong className="text-navy-900">{t.alsoNuansLead}</strong> {t.alsoNuans}{" "}
              <LocaleLink href="/nuans" className="text-gold-600 underline hover:text-gold-500">
                {t.alsoNuansCta}
              </LocaleLink>
              .
            </p>
          </div>
        </div>
      </section>
    </FormProvider>
  );
}
