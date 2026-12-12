"use client";

import { useState } from "react";
import { strToU8, zipSync } from "fflate";
import { Download } from "lucide-react";
import { call } from "@/components/dashboard/apiCall";
import type { SavedOpening } from "@/lib/books/opening";
import type { BooksOptions } from "./BooksBoard";
import { Card, INPUT, LABEL, PRIMARY_BUTTON, money, type Act } from "./ui";

// Two jobs that are done rarely: carrying the balances over from the old
// books, and taking a full copy of these books to keep on the owner's computer.

const LAST_DAY_OF_OLD_BOOKS = "2026-12-31";
const dollars = (cents: number) => (cents / 100).toFixed(2);

function cents(typed: string): number {
  const amount = Number(typed.replace(/[$,\s]/g, ""));
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function StartingBalances({ options, opening, busy, act }: { options: BooksOptions; opening: SavedOpening | null; busy: boolean; act: Act }) {
  const [date, setDate] = useState(opening?.date ?? LAST_DAY_OF_OLD_BOOKS);
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      options.openingAccounts.map((account) => {
        const saved = opening?.balances[account.code];
        return [account.code, saved ? dollars(saved) : ""];
      }),
    ),
  );

  // Shown as the owner types, so it can be compared with the old balance sheet before saving.
  const retained = options.openingAccounts.reduce(
    (total, account) => total + (account.owned ? 1 : -1) * cents(typed[account.code] ?? ""),
    0,
  );

  function save(event: React.FormEvent) {
    event.preventDefault();
    void act(async () => {
      const balances = Object.fromEntries(Object.entries(typed).filter(([, value]) => value.trim() !== ""));
      await call("/api/admin/books/opening", "POST", { date, balances });
      return `Starting balances saved as at ${date}.`;
    });
  }

  const group = (owned: boolean) =>
    options.openingAccounts
      .filter((account) => account.owned === owned)
      .map((account) => (
        <label key={account.code} className={LABEL}>
          {account.name}
          <input
            inputMode="decimal"
            placeholder="0.00"
            autoComplete="off"
            value={typed[account.code] ?? ""}
            onChange={(event) => setTyped({ ...typed, [account.code]: event.target.value })}
            className={INPUT}
          />
        </label>
      ));

  return (
    <Card
      title="Starting balances"
      hint="Copy these from the QuickBooks balance sheet as at the last day of the old books. Leave a box empty for zero. Type a minus sign for the opposite of normal, such as a GST/HST refund still to come."
    >
      <form onSubmit={save} className="space-y-5">
        <label className={`${LABEL} max-w-xs`}>
          Balance sheet date
          <input type="date" required value={date} onChange={(event) => setDate(event.target.value)} className={INPUT} />
        </label>
        <div>
          <h3 className="text-sm font-semibold text-navy-900">What the company has</h3>
          <div className="mt-2 grid gap-4 md:grid-cols-3">{group(true)}</div>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-navy-900">What the company owes, and share capital</h3>
          <div className="mt-2 grid gap-4 md:grid-cols-3">{group(false)}</div>
        </div>
        <p className="rounded-md border-l-4 border-gold-500 bg-cream-50 px-3 py-2 text-sm">
          Retained earnings will be <span className="font-semibold">{money(retained)}</span>. It should equal retained
          earnings plus the year&apos;s net income on the QuickBooks balance sheet. If it does not, a balance is missing
          or mistyped.
        </p>
        <div className="flex items-center justify-end gap-3">
          {opening && <span className="text-sm text-gray-600">Saved balances are as at {opening.date}. Saving again replaces them.</span>}
          <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
            Save starting balances
          </button>
        </div>
      </form>
    </Card>
  );
}

interface Backup {
  takenOn: string;
  receipts: { id: number; original_name: string }[];
}

const README = `K-Books backup, Korporex Business Solutions Inc.

k-books-data.json   every entry, posting, GST/HST return marked as filed, receipt record,
                    imported statement and Stripe reference, vendor memory and category.
                    Amounts are whole cents; a positive posting is a debit, a negative one a credit.
receipts/           the receipt files, named <receipt id>-<original name>.

Keep this file. The CRA requires business records to be kept, and to be available in Canada.
`;

async function buildBackup(): Promise<{ name: string; file: Blob; receipts: number; missing: number }> {
  const backup = (await call("/api/admin/books/backup", "GET")) as unknown as Backup;
  const files: Record<string, Uint8Array> = {
    "README.txt": strToU8(README),
    "k-books-data.json": strToU8(JSON.stringify(backup, null, 1)),
  };
  let missing = 0;
  for (const receipt of backup.receipts) {
    const response = await fetch(`/api/admin/books/receipts/${receipt.id}`);
    if (!response.ok) {
      missing += 1;
      continue;
    }
    const safeName = receipt.original_name.replace(/[\\/:*?"<>|]/g, "_");
    files[`receipts/${receipt.id}-${safeName}`] = new Uint8Array(await response.arrayBuffer());
  }
  // Receipts are already compressed formats; storing them as they are is fastest.
  const zipped = zipSync(files, { level: 0 });
  return {
    name: `k-books-backup-${backup.takenOn}.zip`,
    file: new Blob([zipped.slice().buffer], { type: "application/zip" }),
    receipts: backup.receipts.length - missing,
    missing,
  };
}

function BackupCard({ busy, act }: { busy: boolean; act: Act }) {
  const download = () =>
    act(async () => {
      const { name, file, receipts, missing } = await buildBackup();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = name;
      link.click();
      URL.revokeObjectURL(link.href);
      if (missing > 0) throw new Error(`${name} was saved, but ${missing} receipt ${missing === 1 ? "file" : "files"} could not be fetched. Try again.`);
      return `${name} saved to your Downloads folder, with ${receipts} receipt ${receipts === 1 ? "file" : "files"}.`;
    });

  return (
    <Card
      title="Backup"
      hint="One zip file with the whole of the books and every receipt. Download it at least once a month and keep it on your computer; that copy is also what keeps the records available in Canada."
    >
      <button type="button" disabled={busy} onClick={() => void download()} className={PRIMARY_BUTTON}>
        <Download className="h-4 w-4" /> Download full backup
      </button>
    </Card>
  );
}

export function SetupTab({ options, opening, busy, act }: { options: BooksOptions; opening: SavedOpening | null; busy: boolean; act: Act }) {
  return (
    <div className="space-y-6">
      <StartingBalances options={options} opening={opening} busy={busy} act={act} />
      <BackupCard busy={busy} act={act} />
    </div>
  );
}
