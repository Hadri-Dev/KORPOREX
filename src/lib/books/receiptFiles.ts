import { ensurePrivateBucket } from "@/lib/storageBuckets";
import { getSupabaseServiceClient } from "@/lib/supabase";
import { InputError } from "./errors";
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  RECEIPT_TYPES_LABEL,
  isSha256,
  receiptContentType,
  receiptStoragePath,
  sha256Hex,
} from "./receiptRules";
import { addReceipt, findReceipt, removeWaitingReceipt, type BooksRpc } from "./store";

// Server-only store for receipt files (/dashboard/k-books). The files live
// in a private Supabase Storage bucket; books_receipts records each one and
// which expense it belongs to. Nothing here is public: uploads and downloads
// both go through short-lived signed URLs that only an admin route hands out.

export const RECEIPTS_BUCKET = "books-receipts";

const DOWNLOAD_URL_TTL_SECONDS = 60;

function bucket() {
  return getSupabaseServiceClient().storage.from(RECEIPTS_BUCKET);
}

function ensureBucket(): Promise<void> {
  return ensurePrivateBucket(RECEIPTS_BUCKET, {
    fileSizeLimit: RECEIPT_MAX_BYTES,
    allowedMimeTypes: [...new Set(Object.values(RECEIPT_TYPES))],
  });
}

export interface ReceiptUpload {
  fileName: string;
  /** SHA-256 of the file, worked out in the browser and re-checked on confirm. */
  sha256: string;
}

function checked(upload: ReceiptUpload): { contentType: string; path: string } {
  const contentType = receiptContentType(upload.fileName);
  if (!contentType) throw new InputError(`${upload.fileName}: not a receipt file (${RECEIPT_TYPES_LABEL}).`);
  if (!isSha256(upload.sha256)) throw new InputError(`${upload.fileName}: could not be read.`);
  return { contentType, path: receiptStoragePath(upload.sha256, upload.fileName) };
}

export type ReceiptTicket =
  | { duplicate: true; name: string }
  | { duplicate: false; bucket: string; path: string; token: string; contentType: string };

// The browser sends the file straight to Supabase with this ticket, so a large
// scan never passes through (and is not capped by) the Vercel function.
export async function createReceiptTicket(rpc: BooksRpc, upload: ReceiptUpload, size: number): Promise<ReceiptTicket> {
  const { contentType, path } = checked(upload);
  if (size <= 0) throw new InputError(`${upload.fileName}: the file is empty.`);
  if (size > RECEIPT_MAX_BYTES) throw new InputError(`${upload.fileName}: larger than 20 MB.`);

  const existing = await findReceipt(rpc, { sha256: upload.sha256 });
  if (existing) return { duplicate: true, name: existing.name };

  await ensureBucket();
  // upsert: an earlier attempt may have uploaded the file and then failed before it was recorded.
  const { data, error } = await bucket().createSignedUploadUrl(path, { upsert: true });
  if (error) throw new Error(error.message);
  return { duplicate: false, bucket: RECEIPTS_BUCKET, path: data.path, token: data.token, contentType };
}

/**
 * Records an uploaded receipt, after checking that the stored file really has
 * the fingerprint it was filed under. That fingerprint is what stops the same
 * receipt being claimed twice, so it is not taken on trust from the browser.
 */
export async function confirmReceiptUpload(
  rpc: BooksRpc,
  upload: ReceiptUpload,
): Promise<{ id: number; name: string; duplicate: boolean }> {
  const { path } = checked(upload);
  const { data, error } = await bucket().download(path);
  if (error || !data) throw new InputError(`${upload.fileName}: the upload did not arrive. Try again.`);
  if ((await sha256Hex(await data.arrayBuffer())) !== upload.sha256) {
    await bucket().remove([path]);
    throw new InputError(`${upload.fileName}: the upload was damaged. Try again.`);
  }
  return addReceipt(rpc, { name: upload.fileName.slice(0, 200), storedPath: path, sha256: upload.sha256 });
}

export async function receiptDownloadUrl(rpc: BooksRpc, receiptId: number): Promise<string | null> {
  const receipt = await findReceipt(rpc, { id: receiptId });
  if (!receipt) return null;
  const { data, error } = await bucket().createSignedUrl(receipt.storedPath, DOWNLOAD_URL_TTL_SECONDS);
  if (error) return null;
  return data.signedUrl;
}

/** Removes a receipt uploaded by mistake: its record first (which refuses an attached one), then its file. */
export async function deleteWaitingReceipt(rpc: BooksRpc, receiptId: number): Promise<void> {
  const storedPath = await removeWaitingReceipt(rpc, receiptId);
  const { error } = await bucket().remove([storedPath]);
  // The record is gone, so the receipt no longer shows anywhere. A file left
  // behind is only wasted space, and uploading the same file again replaces it.
  if (error) console.error("[books-receipts] file not deleted:", storedPath, error.message);
}
