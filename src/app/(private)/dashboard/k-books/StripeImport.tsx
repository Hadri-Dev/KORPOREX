"use client";

import { useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { call } from "@/components/dashboard/apiCall";
import { saveFile } from "@/components/dashboard/saveFile";
import { monthPieces, stripeTotals, type DaySpan, type StripePreviewItem } from "@/lib/books/stripeImport";
import type { BooksOptions } from "./BooksBoard";
import { Card, INPUT, LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON, money, type Act } from "./ui";

// Shows what Stripe took in, refunded and paid out between two days, and adds
// the ticked items to the books. From the books' start date the daily run does
// this by itself; this card is for looking, for catching up, and for the few
// payments whose tax Stripe has no record of.

interface Row extends StripePreviewItem {
  include: boolean;
  province: string;
  tax: string;
}

interface Loaded {
  from: string;
  to: string;
  rows: Row[];
  stripeBalanceCents: number;
  booksBalanceCents: number;
}

const dollars = (cents: number) => (cents / 100).toFixed(2);

interface Checked {
  items: StripePreviewItem[];
  stripeBalanceCents: number;
  booksBalanceCents: number;
}

const MONTH = new Intl.DateTimeFormat("en-CA", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthName = (piece: DaySpan) => MONTH.format(new Date(`${piece.from}T00:00:00Z`));

export function StripeImport({ today, options, busy, act }: { today: string; options: BooksOptions; busy: boolean; act: Act }) {
  const [days, setDays] = useState({
    from: `${today.slice(0, 8)}01`,
    to: today,
  });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  /** What is being read or saved right now, for a period that takes several requests. */
  const [progress, setProgress] = useState<string | null>(null);

  const check = () =>
    act(async () => {
      if (!days.from || !days.to || days.from > days.to) throw new Error("Choose a start date and an end date, with the start first.");
      try {
        // One month per request; a payment's date decides its month, so none shows twice.
        const items: StripePreviewItem[] = [];
        let last: Checked | null = null;
        for (const piece of monthPieces(days)) {
          setProgress(`Reading ${monthName(piece)} from Stripe...`);
          last = (await call("/api/admin/books/stripe", "POST", piece)) as unknown as Checked;
          items.push(...last.items);
        }
        if (!last) return null;
        showChecked(items, last);
      } finally {
        setProgress(null);
      }
      return null;
    });

  function showChecked(items: StripePreviewItem[], result: Checked) {
    setLoaded({
      ...days,
      stripeBalanceCents: result.stripeBalanceCents,
      booksBalanceCents: result.booksBalanceCents,
      rows: items.map((entry) => ({
        ...entry,
        include: !entry.inBooks,
        province: entry.item.type === "payout" ? "" : entry.item.province,
        tax: entry.item.type === "payout" ? "" : dollars(entry.item.gstHstCents),
      })),
    });
  }

  function change(reference: string, patch: Partial<Row>) {
    setLoaded(
      (current) =>
        current && {
          ...current,
          rows: current.rows.map((row) => (row.item.reference === reference ? { ...row, ...patch } : row)),
        },
    );
  }

  const chosen = loaded?.rows.filter((row) => row.include && !row.inBooks) ?? [];
  const totals = stripeTotals(loaded?.rows ?? []);

  const exportExcel = () =>
    act(async () => {
      if (!loaded) return null;
      const response = await fetch("/api/admin/books/stripe/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: loaded.from,
          to: loaded.to,
          items: loaded.rows.map(({ item, inBooks }) => ({ item, inBooks })),
        }),
      });
      if (!response.ok) {
        const reply = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(reply.error ?? `The Excel file could not be made (${response.status})`);
      }
      const name = `Korporex-Stripe-${loaded.from}-to-${loaded.to}.xlsx`;
      saveFile(name, await response.blob());
      return `${name} saved to your Downloads folder.`;
    });

  const save = () =>
    act(async () => {
      if (!loaded) return null;
      const overrides = Object.fromEntries(
        chosen
          .filter(({ item }) => item.type !== "payout" && !item.certain)
          .map((row) => [row.item.reference, { province: row.province, tax: row.tax }]),
      );
      // Saved a month at a time, like the reading. A month already saved is
      // skipped if this is run again, so stopping part-way loses nothing.
      let added = 0;
      try {
        for (const piece of monthPieces(loaded)) {
          const references = chosen
            .filter(({ item }) => item.date >= piece.from && item.date <= piece.to)
            .map(({ item }) => item.reference);
          if (references.length === 0) continue;
          setProgress(`Saving ${monthName(piece)}...`);
          const saved = (await call("/api/admin/books/stripe/import", "POST", {
            ...piece,
            references,
            overrides,
          })) as {
            added: number;
          };
          added += saved.added;
        }
      } finally {
        setProgress(null);
      }
      setLoaded(null);
      return `Saved ${added} ${added === 1 ? "item" : "items"} from Stripe to the books.`;
    });

  return (
    <Card
      title="Sales from Stripe"
      hint="Every payment on the website becomes a sale here, with its GST/HST and the Stripe fee. From January 1, 2027 this happens by itself each morning. Use Check Stripe to look at any period, a whole year if you like, or to bring in earlier days."
    >
      <div className="flex flex-wrap items-end gap-4">
        <label className={LABEL}>
          From
          <input type="date" value={days.from} onChange={(e) => setDays({ ...days, from: e.target.value })} className={INPUT} />
        </label>
        <label className={LABEL}>
          To
          <input type="date" value={days.to} onChange={(e) => setDays({ ...days, to: e.target.value })} className={INPUT} />
        </label>
        <button type="button" disabled={busy} onClick={() => void check()} className={SECONDARY_BUTTON}>
          <RefreshCw className="h-4 w-4" /> Check Stripe
        </button>
        {progress && (
          <p role="status" className="pb-2 text-sm text-gray-600">
            {progress}
          </p>
        )}
      </div>

      {loaded && (
        <div className="mt-5">
          <p className="text-sm text-gray-600">
            {loaded.from} to {loaded.to}: {loaded.rows.length} {loaded.rows.length === 1 ? "item" : "items"} in Stripe. Stripe is holding{" "}
            {money(loaded.stripeBalanceCents)} right now; the books say {money(loaded.booksBalanceCents)}.
          </p>
          <dl className="mt-3 grid gap-x-6 gap-y-2 rounded-md border border-gray-200 bg-cream-50 px-4 py-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              [`Sales (${totals.saleCount})`, totals.paidCents],
              [`Refunds (${totals.refundCount})`, -totals.refundedCents],
              ["Sales less refunds, before tax", totals.netBeforeTaxCents],
              ["GST/HST collected", totals.gstHstCents],
              ...(totals.qstCents !== 0 ? [["QST collected", totals.qstCents] as const] : []),
              ["Stripe fees", totals.feeCents],
              [`Paid out to RBC (${totals.payoutCount})`, totals.paidOutCents],
            ].map(([label, cents]) => (
              <div key={label}>
                <dt className="text-xs text-gray-500">{label}</dt>
                <dd className="font-semibold tabular-nums text-navy-900">{money(Number(cents))}</dd>
              </div>
            ))}
          </dl>
          {loaded.rows.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                    <th className="px-2 py-2 font-medium">Save</th>
                    <th className="px-2 py-2 font-medium">Date</th>
                    <th className="px-2 py-2 font-medium">What</th>
                    <th className="px-2 py-2 font-medium">Province</th>
                    <th className="px-2 py-2 text-right font-medium">Paid</th>
                    <th className="px-2 py-2 text-right font-medium">GST/HST in it</th>
                    <th className="px-2 py-2 text-right font-medium">Stripe fee</th>
                  </tr>
                </thead>
                <tbody>
                  {loaded.rows.map((row) => {
                    const { item } = row;
                    const editable = item.type !== "payout" && !item.certain && !row.inBooks;
                    return (
                      <tr key={item.reference} className={`border-b border-gray-100 align-top ${row.inBooks ? "text-gray-400" : ""}`}>
                        <td className="px-2 py-2">
                          {row.inBooks ? (
                            <span className="text-xs">Already in the books</span>
                          ) : (
                            <input
                              type="checkbox"
                              aria-label={`Save ${item.reference}`}
                              checked={row.include}
                              onChange={(event) =>
                                change(item.reference, {
                                  include: event.target.checked,
                                })
                              }
                              className="mt-1 h-4 w-4"
                            />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2">{item.date}</td>
                        {item.type === "payout" ? (
                          <>
                            <td className="px-2 py-2" colSpan={2}>
                              Stripe paid out to the RBC account
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{money(item.amountCents)}</td>
                            <td colSpan={2} />
                          </>
                        ) : (
                          <>
                            <td className="px-2 py-2">
                              {item.type === "refund" && <span className="font-medium">Refund: </span>}
                              {item.customer}
                              <span className="block text-xs text-gray-500">{item.label}</span>
                              {editable && (
                                <span className="block text-xs text-amber-800">
                                  Stripe has no record of the tax on this one. Check the province and the GST/HST.
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-2">
                              {editable ? (
                                <select
                                  aria-label={`Province, ${item.reference}`}
                                  value={row.province}
                                  onChange={(event) =>
                                    change(item.reference, {
                                      province: event.target.value,
                                    })
                                  }
                                  className={`${INPUT} mt-0 w-40`}
                                >
                                  {options.regions.map((region) => (
                                    <option key={region} value={region}>
                                      {region}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                item.province || "Not recorded"
                              )}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                              {money(item.type === "refund" ? -item.totalCents : item.totalCents)}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                              {editable ? (
                                <input
                                  aria-label={`GST/HST, ${item.reference}`}
                                  inputMode="decimal"
                                  value={row.tax}
                                  onChange={(event) =>
                                    change(item.reference, {
                                      tax: event.target.value,
                                    })
                                  }
                                  className={`${INPUT} mt-0 w-24 text-right`}
                                />
                              ) : (
                                <>
                                  {money(item.type === "refund" ? -item.gstHstCents : item.gstHstCents)}
                                  {item.qstCents > 0 && (
                                    <span className="block text-xs text-gray-500">plus QST {money(item.qstCents)}</span>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{money(item.feeCents)}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
            <button type="button" disabled={busy || loaded.rows.length === 0} onClick={() => void exportExcel()} className={SECONDARY_BUTTON}>
              <Download className="h-4 w-4" /> Export to Excel
            </button>
            <button type="button" disabled={busy} onClick={() => setLoaded(null)} className={SECONDARY_BUTTON}>
              Close without saving
            </button>
            <button type="button" disabled={busy || chosen.length === 0} onClick={() => void save()} className={PRIMARY_BUTTON}>
              Save {chosen.length} to the books
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
