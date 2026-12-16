"use client";

import { useEffect, useState, type ReactNode } from "react";

// Small shared pieces for the K-Books tabs.

export const INPUT =
  "mt-1 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm focus:border-navy-500 focus:outline-none";
export const LABEL = "block text-xs font-medium text-gray-600";
export const PRIMARY_BUTTON =
  "inline-flex items-center gap-2 rounded-md bg-navy-900 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50";
export const SECONDARY_BUTTON =
  "inline-flex cursor-pointer items-center gap-2 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-navy-900 hover:bg-gray-50 disabled:opacity-50";
export const LINK_BUTTON = "text-sm font-medium text-navy-900 underline hover:text-navy-700 disabled:opacity-50";

const CAD = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });

export function money(cents: number): string {
  return CAD.format(cents / 100);
}

/** The GST/HST inside a tax-included total, as the figure to pre-fill in a form. */
export function suggestedTax(total: string, taxed: boolean, hstPercent: number): string {
  const amount = Number(total.replace(/[$,\s]/g, ""));
  if (!taxed || !Number.isFinite(amount)) return "0.00";
  return ((amount * hstPercent) / (100 + hstPercent)).toFixed(2);
}

/**
 * Runs one action for the owner: shows the message it returns (or its error)
 * and reloads the figures. Every tab gets the same one from BooksBoard.
 */
export type Act = (work: () => Promise<string | null>) => Promise<void>;

export function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h2 className="font-semibold text-navy-900">{title}</h2>
      {hint && <p className="mt-1 text-sm text-gray-600">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export interface Column<Row> {
  header: string;
  amount?: boolean;
  cell: (row: Row) => ReactNode;
  /** Shown under the column in the totals row. */
  total?: ReactNode;
}

export function EntryTable<Row extends { id: number; voided: boolean }>({
  rows,
  columns,
  empty,
  busy,
  onCancel,
  onEdit,
}: {
  rows: Row[];
  columns: Column<Row>[];
  empty: string;
  busy: boolean;
  onCancel: (row: Row) => void;
  /** Rows this returns a handler for get an Edit link. */
  onEdit?: (row: Row) => (() => void) | null;
}) {
  // Cancelled entries stay in the records for good, but they are noise day to day.
  const [showCancelled, setShowCancelled] = useState(false);
  // Deleting (the owner's word; the records keep the entry, marked cancelled)
  // takes two clicks on the same link instead of a pop-up: the first arms it,
  // the second does it. Clicking elsewhere, or waiting, disarms it.
  const [armedId, setArmedId] = useState<number | null>(null);
  useEffect(() => {
    if (armedId === null) return;
    const timer = setTimeout(() => setArmedId(null), 5000);
    return () => clearTimeout(timer);
  }, [armedId]);
  if (rows.length === 0) return <p className="text-sm text-gray-500">{empty}</p>;
  const cancelledCount = rows.filter((row) => row.voided).length;
  const shown = showCancelled ? rows : rows.filter((row) => !row.voided);
  const cellClass = (column: Column<Row>) => `px-3 py-2 ${column.amount ? "whitespace-nowrap text-right tabular-nums" : ""}`;
  const hasTotals = columns.some((column) => column.total !== undefined);
  return (
    <div className="overflow-x-auto">
      {cancelledCount > 0 && (
        <label className="mb-2 flex items-center gap-2 text-xs text-gray-600">
          <input type="checkbox" checked={showCancelled} onChange={(event) => setShowCancelled(event.target.checked)} />
          Show deleted and corrected entries ({cancelledCount})
        </label>
      )}
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
            {columns.map((column) => (
              <th key={column.header} className={`${cellClass(column)} font-medium`}>
                {column.header}
              </th>
            ))}
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.id} className={`border-b border-gray-100 ${row.voided ? "text-gray-400 line-through" : ""}`}>
              {columns.map((column) => (
                <td key={column.header} className={cellClass(column)}>
                  {column.cell(row)}
                </td>
              ))}
              <td className="whitespace-nowrap px-3 py-2 text-right">
                {!row.voided && onEdit?.(row) && (
                  <button type="button" disabled={busy} onClick={onEdit(row) ?? undefined} className={`${LINK_BUTTON} mr-4`}>
                    Edit
                  </button>
                )}
                {row.voided ? (
                  <span className="inline-block text-xs text-gray-500 no-underline">Deleted</span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (armedId !== row.id) return setArmedId(row.id);
                      setArmedId(null);
                      onCancel(row);
                    }}
                    onBlur={() => setArmedId((current) => (current === row.id ? null : current))}
                    className={
                      armedId === row.id
                        ? "rounded bg-red-700 px-2 py-0.5 text-sm font-semibold text-white disabled:opacity-50"
                        : "text-sm font-medium text-red-700 underline hover:text-red-800 disabled:opacity-50"
                    }
                  >
                    {armedId === row.id ? "Click again to delete" : "Delete"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        {hasTotals && (
          <tfoot>
            <tr className="font-semibold text-navy-900">
              {columns.map((column, index) => (
                <td key={column.header} className={cellClass(column)}>
                  {index === 0 ? "Total" : column.total}
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export function ReceiptLink({ receipt }: { receipt: { id: number; name: string } | null }) {
  if (!receipt) return null;
  return (
    <a
      href={`/api/admin/books/receipts/${receipt.id}`}
      target="_blank"
      rel="noopener noreferrer"
      title={receipt.name}
      className={LINK_BUTTON}
    >
      View
    </a>
  );
}
