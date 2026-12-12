import { supabaseBooksRpc } from "@/lib/books/supabaseRpc";
import { buildYearEndWorkbook } from "@/lib/books/yearEnd";
import { handleBooks, year } from "../handle";

// Admin-only: the year-end Excel package for the accountant.
//
//   GET /api/admin/books/export?year=2027

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function GET(req: Request): Promise<Response> {
  return handleBooks("export", async () => {
    const fiscalYear = year.parse(new URL(req.url).searchParams.get("year"));
    const workbook = await buildYearEndWorkbook(supabaseBooksRpc, fiscalYear);
    return new Response(new Uint8Array(workbook), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Korporex-year-end-${fiscalYear}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
