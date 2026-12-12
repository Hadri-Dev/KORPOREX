import { AlertCircle } from "lucide-react";
import { MONEY_MOVES, ONTARIO_HST_PERCENT, SALE_REGIONS, type Chart } from "@/lib/books/chart";
import { isQuarterNumber, quarterContaining, quarterOf } from "@/lib/books/hst";
import { loadBooks } from "@/lib/books/load";
import { openingAccounts } from "@/lib/books/opening";
import { torontoDate } from "@/lib/officeRenewalLogic";
import { BooksBoard, type BooksOptions } from "./BooksBoard";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Korporex's own bookkeeping: expenses with receipts, sales, other money
// movements, the quarterly GST/HST return figures and the year-end Excel
// package. Rules live in src/lib/books/; the data and its safeguards live in
// the books files in supabase/migrations.

function optionsFrom(chart: Chart): BooksOptions {
  return {
    hstPercent: ONTARIO_HST_PERCENT,
    expenseCategories: chart.accounts
      .filter((account) => account.expense)
      .map((account) => ({
        code: account.code,
        name: account.name,
        usuallyHasHst: account.expense?.usuallyHasHst ?? false,
        mostLike: account.basedOn ?? null,
      })),
    paidFromAccounts: chart.accounts.filter((account) => account.paysExpenses).map(({ code, name }) => ({ code, name })),
    depositAccounts: chart.accounts.filter((account) => account.receivesSales).map(({ code, name }) => ({ code, name })),
    regions: SALE_REGIONS,
    openingAccounts: openingAccounts(chart).map(({ code, name, type }) => ({ code, name, owned: type === "asset" })),
    moneyMoves: MONEY_MOVES.map(({ id, label }) => ({ id, label })),
  };
}

export default async function KBooksPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; quarter?: string }>;
}) {
  const sp = await searchParams;
  const today = torontoDate();
  const current = quarterContaining(today);

  const askedYear = Number(sp.year);
  const year = Number.isInteger(askedYear) && askedYear >= 2000 && askedYear <= 2100 ? askedYear : current.year;
  const askedQuarter = Number(sp.quarter);
  const period = quarterOf(year, isQuarterNumber(askedQuarter) ? askedQuarter : year === current.year ? current.quarter : 4);

  const data = await loadBooks(year, period, today);

  if (data.state !== "ok") {
    return (
      <div className="space-y-6">
        <Header />
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <h2 className="font-semibold text-amber-900">
                {data.state === "not-configured" ? "Supabase not configured" : "One-time setup needed"}
              </h2>
              <p className="mt-1 text-sm text-amber-800">
                {data.state === "not-configured" ? (
                  <>
                    Set <code className="rounded bg-amber-100 px-1">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                    <code className="rounded bg-amber-100 px-1">SUPABASE_SERVICE_ROLE_KEY</code>.
                  </>
                ) : (
                  <>
                    Run the newest K-Books file in <code className="rounded bg-amber-100 px-1">supabase/migrations</code>{" "}
                    in the Supabase SQL Editor, then reload this page. ({data.message})
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Header />
      <BooksBoard
        year={year}
        currentYear={current.year}
        today={today}
        options={optionsFrom(data.chart)}
        expenses={data.expenses}
        sales={data.sales}
        transfers={data.transfers}
        waiting={data.waiting}
        report={data.report}
        opening={data.opening}
      />
    </div>
  );
}

function Header() {
  return (
    <div>
      <h1 className="font-serif text-3xl font-semibold text-navy-900">K-Books</h1>
      <p className="mt-1 text-sm text-gray-600">
        Korporex&apos;s own books: receipts and expenses, sales, the quarterly GST/HST return and the year-end file
        for the accountant.
      </p>
    </div>
  );
}
