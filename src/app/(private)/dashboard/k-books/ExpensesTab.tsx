"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { call } from "@/components/dashboard/apiCall";
import type { ExpenseView } from "@/lib/books/entries";
import {
  RECEIPT_ACCEPT,
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES_LABEL,
  receiptContentType,
  sha256Hex,
} from "@/lib/books/receiptRules";
import { readReceiptText, type ReceiptFacts } from "@/lib/books/receiptText";
import type { WaitingReceipt } from "@/lib/books/store";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { BooksOptions } from "./BooksBoard";
import { receiptLines } from "./receiptReader";
import { StatementImport } from "./StatementImport";
import {
  Card,
  EntryTable,
  INPUT,
  LABEL,
  LINK_BUTTON,
  PRIMARY_BUTTON,
  ReceiptLink,
  SECONDARY_BUTTON,
  money,
  suggestedTax,
  TwoClickButton,
  type Act,
} from "./ui";

interface Props {
  year: number;
  today: string;
  options: BooksOptions;
  expenses: ExpenseView[];
  waiting: WaitingReceipt[];
  busy: boolean;
  act: Act;
  onCancel: (entryId: number) => void;
}

/** Sends one receipt to storage and records it. Returns what to tell the owner. */
async function uploadReceipt(file: File): Promise<string> {
  if (!receiptContentType(file.name)) throw new Error(`${file.name}: not a receipt file (${RECEIPT_TYPES_LABEL}).`);
  if (file.size > RECEIPT_MAX_BYTES) throw new Error(`${file.name}: larger than 20 MB.`);

  const upload = { fileName: file.name, sha256: await sha256Hex(await file.arrayBuffer()) };
  const ticket = (await call("/api/admin/books/receipts", "POST", { ...upload, size: file.size })) as
    | { duplicate: true; name: string }
    | { duplicate: false; bucket: string; path: string; token: string; contentType: string };
  if (ticket.duplicate) return `${file.name} was already uploaded`;

  // The storage client sends a File with the File's own type and ignores a
  // contentType option, so the type the API decided on is set on the File.
  const typed = new File([file], file.name, { type: ticket.contentType });
  const { error } = await getSupabaseBrowserClient()
    .storage.from(ticket.bucket)
    .uploadToSignedUrl(ticket.path, ticket.token, typed, { upsert: true });
  if (error) throw new Error(`${file.name}: ${error.message}`);

  await call("/api/admin/books/receipts/confirm", "POST", upload);
  return `${file.name} uploaded`;
}

export function ExpensesTab({ year, today, options, expenses, waiting, busy, act, onCancel }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [receipt, setReceipt] = useState<WaitingReceipt | null>(null);
  const [editing, setEditing] = useState<ExpenseView | null>(null);
  const formCard = useRef<HTMLDivElement>(null);
  const blank = {
    date: today,
    vendor: "",
    category: options.expenseCategories[0]?.code ?? "",
    total: "",
    tax: "",
    paidFrom: options.paidFromAccounts[0]?.code ?? "",
    note: "",
  };
  const [form, setForm] = useState(blank);
  // Until the owner types their own figure, the tax follows the total at Ontario's rate.
  const [taxTyped, setTaxTyped] = useState(false);

  function change(field: keyof typeof blank, value: string) {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (!taxTyped && (field === "total" || field === "category")) {
        const category = options.expenseCategories.find((candidate) => candidate.code === next.category);
        next.tax = suggestedTax(next.total, category?.usuallyHasHst ?? false, options.hstPercent);
      }
      return next;
    });
    if (field === "tax") setTaxTyped(true);
  }

  // Reading a receipt fills the form in for the owner to check. `reading` is
  // the progress line; `readResult` says what was filled in, or that nothing was.
  const [reading, setReading] = useState<string | null>(null);
  const [readResult, setReadResult] = useState<string | null>(null);
  /** Counts the reads started, so a slow one cannot fill the form after the owner moved on. */
  const readRun = useRef(0);

  function stopReading() {
    readRun.current += 1;
    setReading(null);
    setReadResult(null);
  }

  function fillFrom(facts: ReceiptFacts) {
    const dollars = (cents: number) => (cents / 100).toFixed(2);
    const foreign = facts.foreignCurrency;
    setForm((current) => ({
      ...current,
      date: facts.date ?? current.date,
      vendor: facts.vendor ?? current.vendor,
      ...(foreign
        ? { note: facts.totalCents === null ? current.note : `Receipt shows ${foreign} ${dollars(facts.totalCents)}` }
        : facts.totalCents === null
          ? {}
          : { total: dollars(facts.totalCents), tax: dollars(facts.taxCents ?? 0) }),
    }));
    // The tax now comes from the receipt itself, so it stops following the total.
    if (!foreign && facts.totalCents !== null) setTaxTyped(true);

    const filled = [facts.date && "the date", facts.vendor && "who was paid"].filter(Boolean);
    if (foreign) {
      const lead = filled.length > 0 ? `Filled in ${filled.join(" and ")}. ` : "";
      setReadResult(
        `${lead}This receipt is in ${foreign}: type the Canadian dollars charged to your card, and the GST/HST if any.`,
      );
    } else if (facts.totalCents !== null) {
      const tax = facts.taxCents === null ? " No GST/HST was found on it, so that is set to 0.00." : "";
      const list = [...filled, "the total", facts.taxCents !== null && "the GST/HST"].filter(Boolean).join(", ");
      setReadResult(`Filled in ${list}.${tax} Check them against the receipt before saving.`);
    } else if (filled.length > 0) {
      setReadResult(`Filled in ${filled.join(" and ")}. The total could not be read; please type it.`);
    } else {
      setReadResult("Nothing could be read from this receipt. Please type the details.");
    }
  }

  function enterReceipt(item: WaitingReceipt) {
    stopReading();
    setReceipt(item);
    // Start clean: nothing typed or read for another receipt may carry over to this one.
    setForm(blank);
    setTaxTyped(false);
    const run = readRun.current;
    const current = () => run === readRun.current;
    void (async () => {
      try {
        const lines = await receiptLines(item.id, item.name, (message) => current() && setReading(message));
        if (current()) fillFrom(readReceiptText(lines, item.name, today));
      } catch {
        if (current()) setReadResult("This receipt could not be read automatically. Please type the details.");
      } finally {
        if (current()) setReading(null);
      }
    })();
    formCard.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const uploadFiles = (files: File[]) =>
    act(async () => {
      const outcomes: string[] = [];
      for (const file of files) outcomes.push(await uploadReceipt(file));
      return `${outcomes.join(". ")}.`;
    });

  const removeReceipt = (item: WaitingReceipt) =>
    act(async () => {
      await call(`/api/admin/books/receipts/${item.id}`, "DELETE");
      if (receipt?.id === item.id) {
        stopReading();
        setReceipt(null);
      }
      return `${item.name} removed.`;
    });

  function stopEditing() {
    stopReading();
    setEditing(null);
    setForm(blank);
    setTaxTyped(false);
  }

  function startEditing(expense: ExpenseView) {
    stopReading();
    setEditing(expense);
    setReceipt(null);
    setForm({
      date: expense.date,
      vendor: expense.vendor,
      category: expense.categoryCode,
      total: (expense.totalCents / 100).toFixed(2),
      tax: (expense.taxCents / 100).toFixed(2),
      paidFrom: expense.paidFromCode,
      note: expense.note,
    });
    // The figure on file is the owner's own; a new total must not overwrite it silently.
    setTaxTyped(true);
    formCard.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    void act(async () => {
      if (editing) {
        await call(`/api/admin/books/entries/${editing.id}`, "PUT", form);
      } else {
        await call("/api/admin/books/entries", "POST", { type: "expense", ...form, receiptId: receipt?.id ?? null });
      }
      const saved = `${editing ? "Changes saved" : "Saved"}: ${form.vendor}, $${form.total}.`;
      stopEditing();
      setReceipt(null);
      return saved;
    });
  }

  const live = expenses.filter((expense) => !expense.voided);
  const sum = (pick: (expense: ExpenseView) => number) => live.reduce((total, expense) => total + pick(expense), 0);

  return (
    <div className="space-y-6">
      <StatementImport options={options} busy={busy} act={act} />

      <Card title="1. Upload receipts" hint="PDFs or photos. They wait here until you enter them below. Click 'Enter this one' and the date, who was paid, the total and the GST/HST are read off the receipt for you to check.">
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={SECONDARY_BUTTON}>
          <Upload className="h-4 w-4" /> Choose receipt files
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={RECEIPT_ACCEPT}
          className="hidden"
          onChange={(event) => {
            const picked = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (picked.length > 0) void uploadFiles(picked);
          }}
        />
        {waiting.length > 0 && (
          <ul className="mt-4 divide-y divide-gray-100 border-t border-gray-100">
            {waiting.map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-2 text-sm">
                <span className="flex-1 break-all">{item.name}</span>
                <ReceiptLink receipt={item} />
                <button type="button" disabled={editing !== null} onClick={() => enterReceipt(item)} className={LINK_BUTTON}>
                  Enter this one
                </button>
                <TwoClickButton label="Remove" armedLabel="Click again to remove" disabled={busy} onConfirm={() => removeReceipt(item)} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div ref={formCard} className="scroll-mt-4">
      <Card
        title={editing ? `Edit expense: ${editing.vendor}, ${editing.date}` : "2. Enter an expense"}
        hint={editing ? "The original stays in the records as corrected; the list shows your new version." : undefined}
      >
        {receipt && !editing && (
          <p className="mb-4 rounded-md border-l-4 border-gold-500 bg-cream-50 px-3 py-2 text-sm">
            Receipt attached: {receipt.name}{" "}
            <button
              type="button"
              onClick={() => {
                stopReading();
                setReceipt(null);
              }}
              className={LINK_BUTTON}
            >
              Remove
            </button>
            {(reading ?? readResult) && (
              <span role="status" className="mt-1 block text-gray-700">
                {reading ?? readResult}
              </span>
            )}
          </p>
        )}
        <form onSubmit={save} className="grid gap-4 md:grid-cols-3">
          <label className={LABEL}>
            Date
            <input type="date" required value={form.date} onChange={(e) => change("date", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            Paid to
            <input required maxLength={200} autoComplete="off" value={form.vendor} onChange={(e) => change("vendor", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            Category
            <select required value={form.category} onChange={(e) => change("category", e.target.value)} className={INPUT}>
              {options.expenseCategories.map((category) => (
                <option key={category.code} value={category.code}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Total paid (tax included)
            <input required inputMode="decimal" placeholder="0.00" value={form.total} onChange={(e) => change("total", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            GST/HST on the receipt
            <input required inputMode="decimal" placeholder="0.00" value={form.tax} onChange={(e) => change("tax", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            Paid from
            <select required value={form.paidFrom} onChange={(e) => change("paidFrom", e.target.value)} className={INPUT}>
              {options.paidFromAccounts.map((account) => (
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
          <div className="flex justify-end gap-3 md:col-span-3">
            {editing && (
              <button type="button" disabled={busy} onClick={stopEditing} className={SECONDARY_BUTTON}>
                Stop editing
              </button>
            )}
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              {editing ? "Save changes" : "Save expense"}
            </button>
          </div>
        </form>
      </Card>
      </div>

      <Card title={`Expenses in ${year}`}>
        <EntryTable
          rows={expenses}
          empty="No expenses entered for this year yet."
          busy={busy}
          onCancel={(expense) => onCancel(expense.id)}
          // A refund from a card statement is the mirror of an expense; the form cannot hold it.
          onEdit={(expense) => (expense.totalCents > 0 ? () => startEditing(expense) : null)}
          columns={[
            { header: "Date", cell: (expense) => expense.date },
            { header: "Paid to", cell: (expense) => expense.vendor },
            { header: "Category", cell: (expense) => expense.categoryName },
            { header: "Total paid", amount: true, cell: (expense) => money(expense.totalCents), total: money(sum((e) => e.totalCents)) },
            { header: "HST claimed", amount: true, cell: (expense) => money(expense.itcCents), total: money(sum((e) => e.itcCents)) },
            { header: "Receipt", cell: (expense) => <ReceiptLink receipt={expense.receipt} /> },
          ]}
        />
      </Card>
    </div>
  );
}
