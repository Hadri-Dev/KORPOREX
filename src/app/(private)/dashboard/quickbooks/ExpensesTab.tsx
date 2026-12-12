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
import type { WaitingReceipt } from "@/lib/books/store";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { BooksOptions } from "./BooksBoard";
import { Card, EntryTable, INPUT, LABEL, LINK_BUTTON, PRIMARY_BUTTON, ReceiptLink, SECONDARY_BUTTON, money, type Act } from "./ui";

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

  function suggestedTax(total: string, categoryCode: string): string {
    const category = options.expenseCategories.find((candidate) => candidate.code === categoryCode);
    const amount = Number(total.replace(/[$,\s]/g, ""));
    if (!category?.usuallyHasHst || !Number.isFinite(amount)) return "0.00";
    return ((amount * options.hstPercent) / (100 + options.hstPercent)).toFixed(2);
  }

  function change(field: keyof typeof blank, value: string) {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (!taxTyped && (field === "total" || field === "category")) next.tax = suggestedTax(next.total, next.category);
      return next;
    });
    if (field === "tax") setTaxTyped(true);
  }

  const uploadFiles = (files: File[]) =>
    act(async () => {
      const outcomes: string[] = [];
      for (const file of files) outcomes.push(await uploadReceipt(file));
      return `${outcomes.join(". ")}.`;
    });

  function save(event: React.FormEvent) {
    event.preventDefault();
    void act(async () => {
      await call("/api/admin/books/entries", "POST", { type: "expense", ...form, receiptId: receipt?.id ?? null });
      const saved = `Saved: ${form.vendor}, $${form.total}.`;
      setForm(blank);
      setTaxTyped(false);
      setReceipt(null);
      return saved;
    });
  }

  const live = expenses.filter((expense) => !expense.voided);
  const sum = (pick: (expense: ExpenseView) => number) => live.reduce((total, expense) => total + pick(expense), 0);

  return (
    <div className="space-y-6">
      <Card title="1. Upload receipts" hint="PDFs or photos. They wait here until you enter them below.">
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
                <button type="button" onClick={() => setReceipt(item)} className={LINK_BUTTON}>
                  Enter this one
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="2. Enter an expense">
        {receipt && (
          <p className="mb-4 rounded-md border-l-4 border-gold-500 bg-cream-50 px-3 py-2 text-sm">
            Receipt attached: {receipt.name}{" "}
            <button type="button" onClick={() => setReceipt(null)} className={LINK_BUTTON}>
              Remove
            </button>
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
          <div className="flex justify-end md:col-span-3">
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              Save expense
            </button>
          </div>
        </form>
      </Card>

      <Card title={`Expenses in ${year}`}>
        <EntryTable
          rows={expenses}
          empty="No expenses entered for this year yet."
          busy={busy}
          onCancel={(expense) => onCancel(expense.id)}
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
