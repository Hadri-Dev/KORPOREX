// Rules for receipt files. Pure and browser-safe: the dashboard pre-checks a
// file with them and the API uses the same rules to decide what it will sign
// an upload for.

export const RECEIPT_MAX_BYTES = 20 * 1024 * 1024;

// The type is taken from the extension, not from what the browser reports,
// which is often empty for phone photos (.heic) on Windows.
export const RECEIPT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
};

export const RECEIPT_ACCEPT = Object.keys(RECEIPT_TYPES)
  .map((extension) => `.${extension}`)
  .join(",");

export const RECEIPT_TYPES_LABEL = "PDF, JPG, PNG, WEBP or HEIC";

function extensionOf(fileName: string): string {
  return fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
}

export function receiptContentType(fileName: string): string | null {
  return RECEIPT_TYPES[extensionOf(fileName)] ?? null;
}

export function isSha256(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

/**
 * Where a receipt lives in the bucket. Built only from the file's own
 * fingerprint, so the same file always maps to the same place and nothing the
 * user typed ends up in a storage path.
 */
export function receiptStoragePath(sha256: string, fileName: string): string {
  return `${sha256.slice(0, 2)}/${sha256}.${extensionOf(fileName)}`;
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
