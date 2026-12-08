import { getSupabaseServiceClient } from "./supabase";
import {
  OFFICE_FILE_MAX_BYTES,
  OFFICE_FILE_TYPES,
  displayOfficeFileName,
  isStoredOfficeFileName,
  officeFileContentType,
  storedOfficeFileName,
} from "./officeFileLogic";

// Server-only store for documents attached to a Registered Office client
// (/dashboard/office-renewals). Files live in a private Supabase Storage
// bucket under "<clientId>/<storedName>"; the bucket itself is the record, so
// there is no table to drift out of step with it. Nothing here is public:
// uploads and downloads both go through short-lived signed URLs that only an
// authenticated admin route hands out.

export const OFFICE_FILES_BUCKET = "office-client-files";

const DOWNLOAD_URL_TTL_SECONDS = 60;

export interface OfficeFile {
  /** Name inside the client's folder; the id used to open or delete it. */
  storedName: string;
  name: string;
  size: number;
  createdAt: string | null;
}

function bucket() {
  return getSupabaseServiceClient().storage.from(OFFICE_FILES_BUCKET);
}

let bucketReady: Promise<void> | null = null;

// The bucket is created on first use so a new environment needs no manual
// setup. A second lookup after a failed create covers two requests racing to
// create it.
function ensureBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const storage = getSupabaseServiceClient().storage;
    if ((await storage.getBucket(OFFICE_FILES_BUCKET)).data) return;
    const created = await storage.createBucket(OFFICE_FILES_BUCKET, {
      public: false,
      fileSizeLimit: OFFICE_FILE_MAX_BYTES,
      allowedMimeTypes: [...new Set(Object.values(OFFICE_FILE_TYPES))],
    });
    if (created.error && !(await storage.getBucket(OFFICE_FILES_BUCKET)).data) {
      throw new Error(`Could not create the file storage bucket: ${created.error.message}`);
    }
  })().catch((err) => {
    bucketReady = null;
    throw err;
  });
  return bucketReady;
}

export async function listClientFiles(clientId: string): Promise<OfficeFile[]> {
  await ensureBucket();
  const { data, error } = await bucket().list(clientId, {
    limit: 1000,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error) throw new Error(error.message);
  return data
    .filter((f) => f.id !== null && isStoredOfficeFileName(f.name))
    .map((f) => ({
      storedName: f.name,
      name: displayOfficeFileName(f.name),
      size: typeof f.metadata?.size === "number" ? f.metadata.size : 0,
      createdAt: f.created_at,
    }));
}

export type UploadTicket =
  | { ok: true; path: string; token: string; contentType: string }
  | { ok: false; error: string };

// The browser sends the file straight to Supabase with this ticket, so a
// large scan never passes through (and is not capped by) the Vercel function.
// The bucket enforces the size and type limits again on its side.
export async function createUploadTicket(clientId: string, fileName: string, size: number): Promise<UploadTicket> {
  const contentType = officeFileContentType(fileName);
  if (!contentType) return { ok: false, error: `${fileName}: this file type is not accepted.` };
  if (size > OFFICE_FILE_MAX_BYTES) return { ok: false, error: `${fileName}: larger than 50 MB.` };
  if (size <= 0) return { ok: false, error: `${fileName}: the file is empty.` };

  await ensureBucket();
  const { data, error } = await bucket().createSignedUploadUrl(`${clientId}/${storedOfficeFileName(fileName)}`);
  if (error) throw new Error(error.message);
  return { ok: true, path: data.path, token: data.token, contentType };
}

export async function clientFileDownloadUrl(clientId: string, storedName: string): Promise<string | null> {
  if (!isStoredOfficeFileName(storedName)) return null;
  const { data, error } = await bucket().createSignedUrl(`${clientId}/${storedName}`, DOWNLOAD_URL_TTL_SECONDS);
  if (error) return null;
  return data.signedUrl;
}

export async function deleteClientFile(clientId: string, storedName: string): Promise<boolean> {
  if (!isStoredOfficeFileName(storedName)) return false;
  const { data, error } = await bucket().remove([`${clientId}/${storedName}`]);
  if (error) throw new Error(error.message);
  return data.length > 0;
}

// Called before a client row is deleted so their documents do not outlive
// them. Lists the folder directly so nothing in it is left behind.
export async function deleteAllClientFiles(clientId: string): Promise<void> {
  await ensureBucket();
  const { data, error } = await bucket().list(clientId, { limit: 1000 });
  if (error) throw new Error(error.message);
  if (data.length === 0) return;
  const removed = await bucket().remove(data.map((f) => `${clientId}/${f.name}`));
  if (removed.error) throw new Error(removed.error.message);
}
