import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { InputError } from "../../src/lib/books/errors";
import type { BooksRpc } from "../../src/lib/books/store";

// Runs the real migrations on an in-memory Postgres, so the tests exercise the
// same SQL functions production does. Only the transport differs: production
// reaches them through Supabase (src/lib/books/supabaseRpc.ts).

const MIGRATION = ["0009_books.sql", "0010_books_card_statements.sql", "0011_books_edit_and_categories.sql",
  "0012_books_opening_and_backup.sql",
  "0013_books_year_lock.sql",
  "0014_books_remove_receipt.sql",
]
  .map((file) => readFileSync(path.join(__dirname, "../../supabase/migrations", file), "utf8"))
  .join("\n");

export interface TestBooks {
  rpc: BooksRpc;
  /** Raw SQL, for asserting what the database itself allows. */
  sql: <T>(query: string) => Promise<T[]>;
  runMigrationAgain: () => Promise<void>;
}

export async function openTestBooks(): Promise<TestBooks> {
  const db = new PGlite();
  // Supabase provides these roles; the migration grants and revokes on them.
  await db.exec("create role anon; create role authenticated; create role service_role;");
  await db.exec(MIGRATION);

  const rpc: BooksRpc = async <T>(fn: string, args: Record<string, unknown>) => {
    const names = Object.keys(args);
    const call = names.map((name, index) => `${name} => $${index + 1}`).join(", ");
    try {
      const result = await db.query<{ result: T }>(
        `select public.${fn}(${call}) as result`,
        names.map((name) => args[name]),
      );
      return result.rows[0]!.result;
    } catch (error) {
      if ((error as { code?: string }).code === "KB001") throw new InputError((error as Error).message);
      throw error;
    }
  };

  return {
    rpc,
    sql: async <T>(query: string) => (await db.query<T>(query)).rows,
    runMigrationAgain: async () => void (await db.exec(MIGRATION)),
  };
}
