// Rules for files attached to a Registered Office client. Pure and
// browser-safe: the dashboard uses them to pre-check a file before upload and
// the API uses the same rules to decide what it will sign an upload for.

export const OFFICE_FILE_MAX_BYTES = 50 * 1024 * 1024;

// The type is taken from the extension, not from what the browser reports:
// Windows often reports no type at all for .doc/.docx when Office is absent.
export const OFFICE_FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

export const OFFICE_FILE_ACCEPT = Object.keys(OFFICE_FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

export const OFFICE_FILE_TYPES_LABEL = "PDF, Word, Excel, JPG or PNG";

export function officeFileContentType(fileName: string): string | null {
  const ext = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
  return OFFICE_FILE_TYPES[ext] ?? null;
}

const MAX_NAME_LENGTH = 120;

// Supabase Storage rejects object keys with accents or most punctuation, so
// "Résolution n°2.pdf" is stored (and shown) as "Resolution n_2.pdf".
export function safeOfficeFileName(fileName: string): string {
  const cleaned = fileName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 ._()-]/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+/g, " ")
    .trim();
  const dot = cleaned.lastIndexOf(".");
  const ext = dot > 0 ? cleaned.slice(dot) : "";
  const base = (dot > 0 ? cleaned.slice(0, dot) : cleaned).slice(0, MAX_NAME_LENGTH - ext.length).trim();
  return `${base || "file"}${ext}`;
}

// Stored names carry a millisecond prefix so the same document can be attached
// twice without overwriting the first copy.
const STORED_NAME = /^\d{13}-[A-Za-z0-9 ._()-]{1,120}$/;

export function storedOfficeFileName(fileName: string, now: number = Date.now()): string {
  return `${now}-${safeOfficeFileName(fileName)}`;
}

export function isStoredOfficeFileName(name: string): boolean {
  return STORED_NAME.test(name) && !name.includes("..");
}

export function displayOfficeFileName(storedName: string): string {
  return storedName.replace(/^\d{13}-/, "");
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
