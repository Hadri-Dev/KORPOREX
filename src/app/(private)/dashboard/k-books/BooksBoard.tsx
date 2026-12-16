"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { call } from "@/components/dashboard/apiCall";
import type { ExpenseView, SaleView, TransferView } from "@/lib/books/entries";
import type { HstReport } from "@/lib/books/hst";
import type { SavedOpening } from "@/lib/books/opening";
import type { WaitingReceipt } from "@/lib/books/store";
import { CategoriesTab } from "./CategoriesTab";
import { ExpensesTab } from "./ExpensesTab";
import { HstTab, OtherMoneyTab, SalesTab, YearEndTab } from "./OtherTabs";
import { SetupTab } from "./SetupTab";
import type { Act } from "./ui";

export interface BooksOptions {
  hstPercent: number;
  /** mostLike: for a category the owner added, the built-in one it is treated like. */
  expenseCategories: { code: string; name: string; usuallyHasHst: boolean; mostLike: string | null }[];
  paidFromAccounts: { code: string; name: string }[];
  depositAccounts: { code: string; name: string }[];
  regions: readonly string[];
  /** Accounts that can carry a starting balance. owned: an asset; otherwise something owed or share capital. */
  openingAccounts: { code: string; name: string; owned: boolean }[];
  moneyMoves: { id: string; label: string }[];
}

interface Props {
  year: number;
  currentYear: number;
  today: string;
  options: BooksOptions;
  expenses: ExpenseView[];
  sales: SaleView[];
  transfers: TransferView[];
  waiting: WaitingReceipt[];
  report: HstReport;
  opening: SavedOpening | null;
}

const TABS = [
  { id: "expenses", label: "Expenses" },
  { id: "sales", label: "Sales" },
  { id: "transfers", label: "Other money" },
  { id: "categories", label: "Categories" },
  { id: "hst", label: "HST return" },
  { id: "yearend", label: "Year-end" },
  { id: "setup", label: "Start and backup" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function BooksBoard({ year, currentYear, today, options, expenses, sales, transfers, waiting, report, opening }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("expenses");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const act: Act = async (work) => {
    setBusy(true);
    try {
      const message = await work();
      if (message !== null) {
        setNotice({ text: message, error: false });
        router.refresh();
      }
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : "Something went wrong. Nothing was saved.", error: true });
    } finally {
      setBusy(false);
    }
  };

  const cancelEntry = (entryId: number) =>
    act(async () => {
      // The records keep a reason for every cancellation. The owner is the only
      // user, so it is filled in rather than asked for each time.
      await call(`/api/admin/books/entries/${entryId}/void`, "POST", { reason: "Cancelled by the owner" });
      return "Entry deleted. A record of it is kept, marked as cancelled, as the CRA requires.";
    });

  const show = (nextYear: number, quarter: number) =>
    router.push(`/dashboard/k-books?year=${nextYear}&quarter=${quarter}`);

  const years = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2];
  if (!years.includes(year)) years.push(year);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg border border-gray-200 bg-white p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setNotice(null);
              }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                tab === item.id ? "bg-navy-900 text-white" : "text-navy-900 hover:bg-gray-50"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <label className="flex items-center gap-2 text-sm text-gray-600">
          Year
          <select
            value={year}
            onChange={(event) => show(Number(event.target.value), report.period.quarter)}
            className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm"
          >
            {years.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      {notice && (
        <p
          role="status"
          className={`rounded-md border px-4 py-3 text-sm ${
            notice.error ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-900"
          }`}
        >
          {notice.text}
        </p>
      )}

      {tab === "expenses" && (
        <ExpensesTab
          year={year}
          today={today}
          options={options}
          expenses={expenses}
          waiting={waiting}
          busy={busy}
          act={act}
          onCancel={cancelEntry}
        />
      )}
      {tab === "sales" && (
        <SalesTab year={year} today={today} options={options} sales={sales} busy={busy} act={act} onCancel={cancelEntry} />
      )}
      {tab === "transfers" && (
        <OtherMoneyTab
          year={year}
          today={today}
          options={options}
          transfers={transfers}
          busy={busy}
          act={act}
          onCancel={cancelEntry}
        />
      )}
      {tab === "categories" && <CategoriesTab options={options} busy={busy} act={act} />}
      {tab === "hst" && <HstTab report={report} busy={busy} act={act} onPickQuarter={(quarter) => show(year, quarter)} />}
      {tab === "yearend" && <YearEndTab year={year} busy={busy} act={act} />}
      {tab === "setup" && <SetupTab options={options} opening={opening} busy={busy} act={act} />}
    </div>
  );
}
