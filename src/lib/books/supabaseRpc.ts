import { getSupabaseServiceClient } from "@/lib/supabase";
import { InputError } from "./errors";
import type { BooksRpc } from "./store";

// Server-only: calls the bookkeeping database functions with the service-role
// key. Never import this from a client component.

/** Raised by the SQL functions for messages meant for the owner (see 0009_books.sql). */
const OWNER_MESSAGE_SQLSTATE = "KB001";
/** PostgREST's code for "no such function": the migration has not been run. */
const FUNCTION_MISSING = "PGRST202";

export class BooksDatabaseError extends Error {
  readonly migrationMissing: boolean;

  constructor(fn: string, message: string, code: string | undefined) {
    super(`${fn}: ${message}`);
    this.migrationMissing = code === FUNCTION_MISSING;
  }
}

export const supabaseBooksRpc: BooksRpc = async <T>(fn: string, args: Record<string, unknown>) => {
  const { data, error } = await getSupabaseServiceClient().rpc(fn, args);
  if (error) {
    if (error.code === OWNER_MESSAGE_SQLSTATE) throw new InputError(error.message);
    throw new BooksDatabaseError(fn, error.message, error.code);
  }
  return data as T;
};
