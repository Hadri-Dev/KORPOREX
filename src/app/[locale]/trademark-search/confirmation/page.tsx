import { Link } from "@/i18n/navigation";
import { CheckCircle, ArrowRight, Mail, Scale, FileSearch } from "lucide-react";
import { stripe } from "@/lib/stripe";
import { TRADEMARK_SEARCH } from "@/lib/trademarkSearch";

export const dynamic = "force-dynamic";

type SearchParams = {
  session_id?: string | string[];
  ref?: string | string[];
  dev?: string | string[];
  business?: string | string[];
};

type PageProps = { searchParams?: SearchParams };

function firstParam(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

const nextSteps = [
  {
    icon: FileSearch,
    title: "Search in Progress",
    body: "Our team runs the search on each mark in your order at the scope you chose, and reviews every report before it is sent.",
  },
  {
    icon: Mail,
    title: "Check Your Email",
    body: "You'll receive a Stripe receipt immediately. The consolidated PDF report follows by express delivery to the email address you provided.",
  },
  {
    // The single most important thing a buyer can misunderstand about this
    // product, so it gets a step of its own rather than a footnote.
    icon: Scale,
    title: "Have It Reviewed",
    body: "The report lists what is on the database; it is not an opinion on registrability or infringement. Korporex is not a law firm or a registered trademark agent. Have a lawyer or trademark agent read the report before you commit to the brand or file an application.",
  },
];

export default async function TrademarkSearchConfirmationPage(props: PageProps) {
  const searchParams = await props.searchParams;
  const sessionId = firstParam(searchParams?.session_id);
  const refFromUrl = firstParam(searchParams?.ref);
  const isDev = firstParam(searchParams?.dev) === "1";
  const isBusiness = firstParam(searchParams?.business) === "1";

  let displayRef = refFromUrl;
  let amountPaid: string | null = null;
  let paid = false;

  if (sessionId && stripe) {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      paid = session.payment_status === "paid";
      displayRef = session.metadata?.orderRef || refFromUrl || displayRef;
      if (session.amount_total != null) {
        amountPaid = `$${(session.amount_total / 100).toFixed(2)} ${(session.currency ?? "cad").toUpperCase()}`;
      }
    } catch (err) {
      console.error("[trademark-search/confirmation] failed to retrieve Stripe session:", err);
    }
  } else if (isDev) {
    paid = true;
  }

  return (
    <>
      <section className="bg-cream-50 py-12 px-6 border-b border-gray-100">
        <div className="max-w-3xl mx-auto text-center">
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 bg-navy-900 flex items-center justify-center">
              <CheckCircle size={32} className="text-gold-500" />
            </div>
          </div>
          <p className="text-xs font-semibold tracking-[0.2em] uppercase text-gold-500 mb-4">
            {isBusiness ? "Order Received" : paid ? "Payment Confirmed" : "Order Received"}
          </p>
          <h1 className="font-serif text-5xl md:text-6xl font-bold text-navy-900 leading-tight mb-6">
            {TRADEMARK_SEARCH.longLabel}
            <br />
            Is Being Prepared
          </h1>
          <p className="text-lg text-gray-600 max-w-xl mx-auto">
            {isBusiness
              ? "Thanks. Your order has been received and billed to your account's monthly invoice. The PDF report is on its way to your inbox by express delivery."
              : "Thanks. Your order has been received and the PDF report is on its way to your inbox by express delivery."}
          </p>
          {(displayRef || amountPaid) && (
            <div className="mt-8 inline-block bg-white border border-gray-200 rounded-lg px-6 py-4 text-left">
              {displayRef && (
                <>
                  <p className="text-xs font-semibold tracking-widest uppercase text-gray-500 mb-1">
                    Order Reference
                  </p>
                  <p className="font-mono text-sm font-semibold text-navy-900">{displayRef}</p>
                </>
              )}
              {amountPaid && (
                <p className="text-xs text-gray-500 mt-2">
                  Amount paid:{" "}
                  <span className="font-medium text-gray-800">{amountPaid}</span>
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="bg-white py-12 px-6">
        <div className="max-w-3xl mx-auto">
          <div className="w-8 h-0.5 bg-gold-500 mb-8" />
          <h2 className="font-serif text-2xl font-bold text-navy-900 mb-10">
            What Happens Next
          </h2>
          <div className="space-y-8">
            {nextSteps.map(({ icon: Icon, title, body }, idx) => (
              <div key={title} className="flex gap-5">
                <div className="shrink-0 flex flex-col items-center">
                  <div className="w-10 h-10 bg-navy-50 flex items-center justify-center">
                    <Icon size={18} className="text-navy-900" />
                  </div>
                  {idx < nextSteps.length - 1 && (
                    <div className="w-px flex-1 bg-gray-100 mt-3" />
                  )}
                </div>
                <div className="pb-8">
                  <p className="font-serif text-lg font-bold text-navy-900 mb-2">{title}</p>
                  <p className="text-sm text-gray-600 leading-relaxed">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-cream-50 py-12 px-6 border-t border-gray-100">
        <div className="max-w-3xl mx-auto">
          <div className="bg-white border border-gray-200 rounded-lg p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="font-serif text-base font-bold text-navy-900 mb-1">
                Incorporating under this name?
              </p>
              <p className="text-sm text-gray-600">
                A trademark search clears the brand. A NUANS report is the
                separate search Ontario, Alberta and New Brunswick require to
                incorporate a named corporation.{" "}
                {displayRef && (
                  <>
                    Quote{" "}
                    <span className="font-mono text-navy-900">{displayRef}</span>{" "}
                    if you have questions about this order.
                  </>
                )}
              </p>
            </div>
            <Link
              href="/nuans"
              className="inline-flex items-center gap-2 bg-navy-900 text-white font-medium px-6 py-3 text-sm tracking-wide hover:bg-navy-800 transition-colors shrink-0"
            >
              Order a NUANS Report <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
