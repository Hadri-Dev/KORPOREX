import { isSupabaseConfigured } from "@/lib/supabase";
import type { Chart } from "./chart";
import type { ExpenseView, SaleView, TransferView } from "./entries";
import type { HstReport, Quarter } from "./hst";
import { currentOpening, type SavedOpening } from "./opening";
import {
  hstReport,
  listExpenses,
  listSales,
  listTransfers,
  loadChart,
  waitingReceipts,
  type WaitingReceipt,
} from "./store";
import { BooksDatabaseError, supabaseBooksRpc } from "./supabaseRpc";

// Everything the K-Books page shows for one year and one quarter.

export type BooksLoad =
  | { state: "not-configured" }
  | { state: "setup-needed"; message: string }
  | {
      state: "ok";
      chart: Chart;
      expenses: ExpenseView[];
      sales: SaleView[];
      transfers: TransferView[];
      waiting: WaitingReceipt[];
      report: HstReport;
      opening: SavedOpening | null;
    };

export async function loadBooks(year: number, period: Quarter, today: string): Promise<BooksLoad> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { state: "not-configured" };
  }
  try {
    const [chart, expenses, sales, transfers, waiting, report, opening] = await Promise.all([
      loadChart(supabaseBooksRpc),
      listExpenses(supabaseBooksRpc, year),
      listSales(supabaseBooksRpc, year),
      listTransfers(supabaseBooksRpc, year),
      waitingReceipts(supabaseBooksRpc),
      hstReport(supabaseBooksRpc, period, today),
      currentOpening(supabaseBooksRpc),
    ]);
    return { state: "ok", chart, expenses, sales, transfers, waiting, report, opening };
  } catch (err) {
    if (err instanceof BooksDatabaseError && err.migrationMissing) {
      return { state: "setup-needed", message: err.message };
    }
    throw err;
  }
}
