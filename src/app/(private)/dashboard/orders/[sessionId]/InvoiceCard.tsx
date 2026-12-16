"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { saveFile } from "@/components/dashboard/saveFile";

// Makes the invoice PDF for a paid order. The owner confirms who it is made
// out to first, because a customer often wants their company's name and
// address on it, not the name on the card.

interface Props {
  sessionId: string;
  defaultName: string;
  defaultAddress: string;
}

const INPUT = "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-navy-900 focus:outline-none";

export function InvoiceCard({ sessionId, defaultName, defaultAddress }: Props) {
  const [name, setName] = useState(defaultName);
  const [address, setAddress] = useState(defaultAddress);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function download(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/orders/${sessionId}/invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, address }),
      });
      if (!response.ok) {
        const reply = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(reply.error ?? `The invoice could not be made (${response.status}).`);
      }
      const fileName = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "Korporex-invoice.pdf";
      saveFile(fileName, await response.blob());
      setMessage({ ok: true, text: `${fileName} saved to your Downloads folder.` });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "The invoice could not be made." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={download} className="space-y-3">
      <p className="text-sm text-gray-600">
        Check who the invoice is made out to, then download it and send it to the customer.
      </p>
      <label className="block text-sm font-medium text-gray-700">
        Made out to
        <input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} className={INPUT} />
      </label>
      <label className="block text-sm font-medium text-gray-700">
        Address (optional)
        <textarea rows={3} maxLength={600} value={address} onChange={(event) => setAddress(event.target.value)} className={INPUT} />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-md bg-navy-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-navy-800 disabled:opacity-60"
      >
        <FileText className="h-4 w-4" /> {busy ? "Making the invoice..." : "Download invoice (PDF)"}
      </button>
      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-green-800" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}
