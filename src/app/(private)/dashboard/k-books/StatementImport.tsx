"use client";

import { useRef, useState } from "react";
import { FileText } from "lucide-react";
import { call } from "@/components/dashboard/apiCall";
import type { PreviewLine, StatementPreview } from "@/lib/books/cardImport";
import type { BooksOptions } from "./BooksBoard";
import { Card, INPUT, PRIMARY_BUTTON, SECONDARY_BUTTON, money, suggestedTax, type Act } from "./ui";

// Upload a credit card statement PDF, check the lines it found, then add the
// ticked ones to the books. Nothing is saved until the last step.

interface Row {
  line: PreviewLine;
  include: boolean;
  vendor: string;
  category: string;
  tax: string;
  /** Once the owner types a tax figure, changing the category leaves it alone. */
  taxTyped: boolean;
}

interface Props {
  options: BooksOptions;
  busy: boolean;
  act: Act;
}

const dollars = (cents: number) => (cents / 100).toFixed(2);

export function StatementImport({ options, busy, act }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [statement, setStatement] = useState<{ periodEnd: string; rows: Row[] } | null>(null);

  const taxFor = (line: PreviewLine, taxed: boolean) =>
    suggestedTax(dollars(line.amountCents), taxed, options.hstPercent);

  function firstGuess(line: PreviewLine): Row {
    const remembered = line.remembered;
    return {
      line,
      include: !line.inBooks,
      vendor: remembered?.vendorName ?? line.description,
      category: remembered?.category ?? "",
      tax: taxFor(line, remembered?.chargesTax ?? false),
      taxTyped: false,
    };
  }

  const read = (file: File) =>
    act(async () => {
      const form = new FormData();
      form.append("file", file);
      const preview = (await call("/api/admin/books/statements", "POST", form)) as unknown as StatementPreview;
      setStatement({ periodEnd: preview.periodEnd, rows: preview.lines.map(firstGuess) });
      return null;
    });

  function change(reference: string, patch: Partial<Row>) {
    setStatement((current) =>
      current && {
        ...current,
        rows: current.rows.map((row) => {
          if (row.line.reference !== reference) return row;
          const next = { ...row, ...patch };
          // The tax follows the category, except that a purchase in another
          // currency normally comes from a vendor that charges no GST/HST.
          if (patch.category !== undefined && !next.taxTyped) {
            const category = options.expenseCategories.find((candidate) => candidate.code === next.category);
            next.tax = taxFor(row.line, (category?.usuallyHasHst ?? false) && !row.line.foreignAmount);
          }
          return next;
        }),
      },
    );
  }

  const chosen = statement?.rows.filter((row) => row.include && !row.line.inBooks) ?? [];
  const unsorted = chosen.filter((row) => row.line.type !== "payment" && !row.category).length;

  const add = () =>
    act(async () => {
      const lines = chosen.map(({ line, vendor, category, tax }) =>
        line.type === "payment"
          ? { type: line.type, reference: line.reference, date: line.date, amountCents: line.amountCents }
          : {
              type: line.type,
              reference: line.reference,
              date: line.date,
              statementDescription: line.description,
              vendor,
              category,
              totalCents: line.amountCents,
              tax,
              foreignAmount: line.foreignAmount,
            },
      );
      const { added } = (await call("/api/admin/books/statements/import", "POST", { lines })) as { added: number };
      setStatement(null);
      return `Saved ${added} ${added === 1 ? "line" : "lines"} from the statement to the books.`;
    });

  return (
    <Card
      title="Credit card statement"
      hint="Upload the RBC credit card statement (PDF). Every charge on it becomes its own expense. You check the list first; nothing is saved until you click Save."
    >
      <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={SECONDARY_BUTTON}>
        <FileText className="h-4 w-4" /> Choose statement PDF
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) void read(picked);
        }}
      />

      {statement && (
        <div className="mt-5">
          <p className="text-sm text-gray-600">
            Statement ending {statement.periodEnd}: {statement.rows.length} lines read, and they add up to the balance
            printed on the statement.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                  <th className="px-2 py-2 font-medium">Save</th>
                  <th className="px-2 py-2 font-medium">Date</th>
                  <th className="px-2 py-2 font-medium">Paid to</th>
                  <th className="px-2 py-2 font-medium">Category</th>
                  <th className="px-2 py-2 text-right font-medium">Total</th>
                  <th className="px-2 py-2 font-medium">GST/HST in it</th>
                </tr>
              </thead>
              <tbody>
                {statement.rows.map((row) => {
                  const { line } = row;
                  const label = `${line.description}, ${line.date}`;
                  return (
                    <tr key={line.reference} className={`border-b border-gray-100 align-top ${line.inBooks ? "text-gray-400" : ""}`}>
                      <td className="px-2 py-2">
                        {line.inBooks ? (
                          <span className="text-xs">Already in the books</span>
                        ) : (
                          <input
                            type="checkbox"
                            aria-label={`Save ${label}`}
                            checked={row.include}
                            onChange={(event) => change(line.reference, { include: event.target.checked })}
                            className="mt-2 h-4 w-4"
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 pt-3">{line.date}</td>
                      {line.type === "payment" || line.inBooks ? (
                        <td colSpan={2} className="px-2 py-2 pt-3">
                          {line.type === "payment" ? "Payment to the card from the RBC chequing account" : line.description}
                        </td>
                      ) : (
                        <>
                          <td className="px-2 py-2">
                            <input
                              aria-label={`Paid to, ${label}`}
                              maxLength={200}
                              value={row.vendor}
                              onChange={(event) => change(line.reference, { vendor: event.target.value })}
                              className={`${INPUT} mt-0 min-w-64`}
                            />
                            <span className="mt-1 block text-xs text-gray-500">
                              {line.type === "refund" && "Refund. "}
                              {line.foreignAmount && `Charged in ${line.foreignAmount}. `}
                              {row.vendor !== line.description && `Statement: ${line.description}`}
                            </span>
                          </td>
                          <td className="px-2 py-2">
                            <select
                              aria-label={`Category, ${label}`}
                              value={row.category}
                              onChange={(event) => change(line.reference, { category: event.target.value })}
                              className={`${INPUT} mt-0 min-w-48`}
                            >
                              <option value="">Choose a category</option>
                              {options.expenseCategories.map((category) => (
                                <option key={category.code} value={category.code}>
                                  {category.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        </>
                      )}
                      <td className="whitespace-nowrap px-2 py-2 pt-3 text-right tabular-nums">
                        {money(line.type === "charge" ? line.amountCents : -line.amountCents)}
                      </td>
                      <td className="px-2 py-2">
                        {line.type !== "payment" && !line.inBooks && (
                          <input
                            aria-label={`GST/HST, ${label}`}
                            inputMode="decimal"
                            value={row.tax}
                            onChange={(event) => change(line.reference, { tax: event.target.value, taxTyped: true })}
                            className={`${INPUT} mt-0 w-24`}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
            {unsorted > 0 && (
              <span className="text-sm text-amber-800">
                Choose a category for {unsorted} more {unsorted === 1 ? "line" : "lines"}, or untick {unsorted === 1 ? "it" : "them"}.
              </span>
            )}
            <button type="button" disabled={busy} onClick={() => setStatement(null)} className={SECONDARY_BUTTON}>
              Close without saving
            </button>
            <button type="button" disabled={busy || chosen.length === 0 || unsorted > 0} onClick={() => void add()} className={PRIMARY_BUTTON}>
              Save {chosen.length} to the books
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
