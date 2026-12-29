"use client";

import { useEffect, useState } from "react";
import { Download, Lock } from "lucide-react";
import { call } from "@/components/dashboard/apiCall";
import type { SaleView, TransferView } from "@/lib/books/entries";
import type { HstReport } from "@/lib/books/hst";
import type { BooksOptions } from "./BooksBoard";
import { StripeImport } from "./StripeImport";
import { Card, EntryTable, INPUT, LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON, money, type Act } from "./ui";

interface EntryTabProps {
  year: number;
  today: string;
  options: BooksOptions;
  busy: boolean;
  act: Act;
  onCancel: (entryId: number) => void;
}

export function SalesTab({ year, today, options, sales, busy, act, onCancel }: EntryTabProps & { sales: SaleView[] }) {
  const blank = {
    date: today,
    customer: "",
    province: options.regions[0] ?? "",
    subtotal: "",
    tax: "",
    depositTo: options.depositAccounts[0]?.code ?? "",
    note: "",
  };
  const [form, setForm] = useState(blank);
  const change = (field: keyof typeof blank, value: string) => setForm((current) => ({ ...current, [field]: value }));

  function save(event: React.FormEvent) {
    event.preventDefault();
    void act(async () => {
      await call("/api/admin/books/entries", "POST", { type: "sale", ...form });
      const saved = `Saved: ${form.customer}, $${form.subtotal} before tax.`;
      setForm(blank);
      return saved;
    });
  }

  const live = sales.filter((sale) => !sale.voided);
  const sum = (pick: (sale: SaleView) => number) => live.reduce((total, sale) => total + pick(sale), 0);

  return (
    <div className="space-y-6">
      <StripeImport today={today} options={options} busy={busy} act={act} />

      <Card title="Enter a sale" hint="Only for a sale that did not go through Stripe.">
        <form onSubmit={save} className="grid gap-4 md:grid-cols-3">
          <label className={LABEL}>
            Date
            <input type="date" required value={form.date} onChange={(e) => change("date", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            Customer
            <input required maxLength={200} autoComplete="off" value={form.customer} onChange={(e) => change("customer", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            Customer&apos;s province
            <select required value={form.province} onChange={(e) => change("province", e.target.value)} className={INPUT}>
              {options.regions.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Amount before tax
            <input required inputMode="decimal" placeholder="0.00" value={form.subtotal} onChange={(e) => change("subtotal", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            GST/HST charged
            <input required inputMode="decimal" placeholder="0.00" value={form.tax} onChange={(e) => change("tax", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            Money went to
            <select required value={form.depositTo} onChange={(e) => change("depositTo", e.target.value)} className={INPUT}>
              {options.depositAccounts.map((account) => (
                <option key={account.code} value={account.code}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
          <label className={`${LABEL} md:col-span-3`}>
            Note (optional)
            <input maxLength={500} autoComplete="off" value={form.note} onChange={(e) => change("note", e.target.value)} className={INPUT} />
          </label>
          <div className="flex justify-end md:col-span-3">
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              Save sale
            </button>
          </div>
        </form>
      </Card>

      <Card title={`Sales in ${year}`}>
        <EntryTable
          rows={sales}
          empty="No sales entered for this year yet."
          busy={busy}
          onCancel={(sale) => onCancel(sale.id)}
          columns={[
            { header: "Date", cell: (sale) => sale.date },
            { header: "Customer", cell: (sale) => sale.customer },
            { header: "Province", cell: (sale) => sale.province },
            { header: "Before tax", amount: true, cell: (sale) => money(sale.subtotalCents), total: money(sum((s) => s.subtotalCents)) },
            { header: "GST/HST", amount: true, cell: (sale) => money(sale.taxCents), total: money(sum((s) => s.taxCents)) },
            {
              header: "Total",
              amount: true,
              cell: (sale) => money(sale.subtotalCents + sale.taxCents),
              total: money(sum((s) => s.subtotalCents + s.taxCents)),
            },
          ]}
        />
      </Card>
    </div>
  );
}

export function OtherMoneyTab({ year, today, options, transfers, busy, act, onCancel }: EntryTabProps & { transfers: TransferView[] }) {
  const blank = { date: today, moveId: options.moneyMoves[0]?.id ?? "", amount: "", note: "" };
  const [form, setForm] = useState(blank);
  const change = (field: keyof typeof blank, value: string) => setForm((current) => ({ ...current, [field]: value }));

  function save(event: React.FormEvent) {
    event.preventDefault();
    void act(async () => {
      await call("/api/admin/books/entries", "POST", { type: "transfer", ...form });
      const saved = `Saved: $${form.amount}.`;
      setForm(blank);
      return saved;
    });
  }

  return (
    <div className="space-y-6">
      <Card title="Record other money in or out" hint="Money that is not a sale and not an expense.">
        <form onSubmit={save} className="grid gap-4 md:grid-cols-3">
          <label className={LABEL}>
            Date
            <input type="date" required value={form.date} onChange={(e) => change("date", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            What happened
            <select required value={form.moveId} onChange={(e) => change("moveId", e.target.value)} className={INPUT}>
              {options.moneyMoves.map((move) => (
                <option key={move.id} value={move.id}>
                  {move.label}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Amount
            <input required inputMode="decimal" placeholder="0.00" value={form.amount} onChange={(e) => change("amount", e.target.value)} className={INPUT} />
          </label>
          <label className={`${LABEL} md:col-span-3`}>
            Note (optional)
            <input maxLength={500} autoComplete="off" value={form.note} onChange={(e) => change("note", e.target.value)} className={INPUT} />
          </label>
          <div className="flex justify-end md:col-span-3">
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              Save
            </button>
          </div>
        </form>
      </Card>

      <Card title={`Other money in ${year}`}>
        <EntryTable
          rows={transfers}
          empty="Nothing recorded for this year yet."
          busy={busy}
          onCancel={(transfer) => onCancel(transfer.id)}
          columns={[
            { header: "Date", cell: (transfer) => transfer.date },
            { header: "What happened", cell: (transfer) => transfer.what },
            { header: "Amount", amount: true, cell: (transfer) => money(transfer.amountCents) },
            { header: "Note", cell: (transfer) => transfer.note },
          ]}
        />
      </Card>
    </div>
  );
}

export function HstTab({
  report,
  busy,
  act,
  onPickQuarter,
}: {
  report: HstReport;
  busy: boolean;
  act: Act;
  onPickQuarter: (quarter: number) => void;
}) {
  const { period } = report;
  const net = report.lines.find((line) => line.line === "109")?.cents ?? 0;
  const verdict =
    net > 0 ? `You owe CRA ${money(net)}.` : net < 0 ? `CRA owes you a refund of ${money(-net)}.` : "Nothing owing.";

  const markFiled = () =>
    act(async () => {
      const sure = window.confirm(
        `Mark ${period.label} as filed with CRA?\n\nDo this only after you have filed these figures. It locks the quarter and cannot be undone.`,
      );
      if (!sure) return null;
      await call("/api/admin/books/hst", "POST", { year: period.year, quarter: period.quarter });
      return `${period.label} is locked as filed.`;
    });

  return (
    <Card title="GST/HST return">
      <div className="flex gap-2">
        {[1, 2, 3, 4].map((quarter) => (
          <button
            key={quarter}
            type="button"
            onClick={() => onPickQuarter(quarter)}
            className={`rounded-md border px-4 py-1.5 text-sm font-medium ${
              quarter === period.quarter
                ? "border-navy-900 bg-navy-900 text-white"
                : "border-gray-200 bg-white text-navy-900 hover:bg-gray-50"
            }`}
          >
            Q{quarter}
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm text-gray-600">
        {period.label}: {period.start} to {period.end}. Due {period.due}.{" "}
        {report.filedOn ? `Marked as filed on ${report.filedOn}.` : "Not filed yet."}
      </p>

      <table className="mt-3 w-full text-sm">
        <tbody>
          {report.lines.map((line) => (
            <tr
              key={line.line}
              className={line.line === "109" ? "border-t-2 border-navy-900 font-semibold" : "border-b border-gray-100"}
            >
              <td className="w-24 px-3 py-2 font-semibold text-navy-900">Line {line.line}</td>
              <td className="px-3 py-2">{line.label}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(line.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-4 text-base font-semibold text-navy-900">{verdict}</p>
      {report.lateEntryCount > 0 && (
        <p className="mt-1 text-sm text-gray-600">
          Includes {report.lateEntryCount} late {report.lateEntryCount === 1 ? "entry" : "entries"} dated before this
          quarter that {report.lateEntryCount === 1 ? "was" : "were"} not on an earlier return.
        </p>
      )}

      {!report.filedOn && (
        <div className="mt-4">
          <button type="button" disabled={busy || report.blocker !== null} onClick={() => void markFiled()} className={PRIMARY_BUTTON}>
            Mark {period.label} as filed
          </button>
          {report.blocker && <p className="mt-2 text-sm text-gray-600">{report.blocker}.</p>}
        </div>
      )}
    </Card>
  );
}

/**
 * Closing a year. The state is fetched when the tab opens, not with the page,
 * so the page still loads before migration 0013 has been run.
 */
function CloseYear({ year, busy, act }: { year: number; busy: boolean; act: Act }) {
  const [closedYears, setClosedYears] = useState<number[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    call("/api/admin/books/year-lock", "GET").then(
      (reply) => current && setClosedYears(reply.closedYears as number[]),
      (error: unknown) => current && setProblem(error instanceof Error ? error.message : "Could not be checked"),
    );
    return () => {
      current = false;
    };
  }, []);

  const closed = closedYears?.includes(year) ?? false;
  const change = (close: boolean) =>
    act(async () => {
      const reply = await call("/api/admin/books/year-lock", "POST", { year, closed: close });
      setClosedYears(reply.closedYears as number[]);
      return close ? `${year} is closed. Nothing dated in ${year} can be changed now.` : `${year} is open again.`;
    });

  return (
    <Card
      title={`Close the year ${year}`}
      hint="Do this once the last GST/HST return of the year is marked as filed and your accountant has the Excel file. After that nothing dated in the year can be added, corrected or cancelled, so the figures your accountant used cannot change. You can reopen the year if your accountant asks for an adjustment."
    >
      {problem ? (
        <p className="text-sm text-red-700">{problem}</p>
      ) : closedYears === null ? (
        <p className="text-sm text-gray-600">Checking...</p>
      ) : closed ? (
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-sm font-semibold text-navy-900">{year} is closed.</p>
          <button type="button" disabled={busy} onClick={() => void change(false)} className={SECONDARY_BUTTON}>
            Reopen {year}
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => void change(true)} className={PRIMARY_BUTTON}>
          <Lock className="h-4 w-4" /> Close {year}
        </button>
      )}
    </Card>
  );
}

export function YearEndTab({ year, busy, act }: { year: number; busy: boolean; act: Act }) {
  return (
    <div className="space-y-6">
      <Card
        title="Year-end package for the accountant"
        hint={`One Excel file for ${year}: profit and loss, balance sheet, trial balance, general ledger, expenses, sales and the GST/HST returns filed.`}
      >
        <a href={`/api/admin/books/export?year=${year}`} className={PRIMARY_BUTTON}>
          <Download className="h-4 w-4" /> Download Excel file
        </a>
      </Card>
      <CloseYear key={year} year={year} busy={busy} act={act} />
    </div>
  );
}
