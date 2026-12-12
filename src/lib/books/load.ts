import { isSupabaseConfigured } from "@/lib/supabase";
import type { ExpenseView, SaleView, TransferView } from "./entries";
import type { HstReport, Quarter } from "./hst";
import { hstReport, listExpenses, listSales, listTransfers, waitingReceipts, type WaitingReceipt } from "./store";
import { BooksDatabaseError, supabaseBooksRpc } from "./supabaseRpc";

// Everything the QuickBooks page shows for one year and one quarter.

export type BooksLoad =
  | { state: "not-configured" }
  | { state: "setup-needed"; message: string }
  | {
      state: "ok";
      expenses: ExpenseView[];
      sales: SaleView[];
      transfers: TransferView[];
      waiting: WaitingReceipt[];
      report: HstReport;
    };

export async function loadBooks(year: number, period: Quarter, today: string): Promise<BooksLoad> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { state: "not-configured" };
  }
  try {
    const [expenses, sales, transfers, waiting, report] = await Promise.all([
      listExpenses(supabaseBooksRpc, year),
      listSales(supabaseBooksRpc, year),
      listTransfers(supabaseBooksRpc, year),
      waitingReceipts(supabaseBooksRpc),
      hstReport(supabaseBooksRpc, period, today),
    ]);
    return { state: "ok", expenses, sales, transfers, waiting, report };
  } catch (err) {
    if (err instanceof BooksDatabaseError && err.migrationMissing) {
      return { state: "setup-needed", message: err.message };
    }
    throw err;
  }
}
