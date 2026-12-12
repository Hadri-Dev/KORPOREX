import { getSupabaseServiceClient } from "./supabase";

// Private Supabase Storage buckets are created on first use, so a new
// environment needs no manual setup.

const ready = new Map<string, Promise<void>>();

export function ensurePrivateBucket(
  name: string,
  limits: { fileSizeLimit: number; allowedMimeTypes: string[] },
): Promise<void> {
  let pending = ready.get(name);
  if (!pending) {
    pending = (async () => {
      const storage = getSupabaseServiceClient().storage;
      if ((await storage.getBucket(name)).data) return;
      const created = await storage.createBucket(name, { public: false, ...limits });
      // A second lookup after a failed create covers two requests racing to create it.
      if (created.error && !(await storage.getBucket(name)).data) {
        throw new Error(`Could not create the file storage bucket: ${created.error.message}`);
      }
    })().catch((err) => {
      ready.delete(name);
      throw err;
    });
    ready.set(name, pending);
  }
  return pending;
}
