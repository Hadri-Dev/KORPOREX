import { z } from "zod";
import { requireAdminOrUnauthorized } from "@/lib/adminApiAuth";
import { getOrderDetail } from "@/lib/dashboardData";
import { InvoiceError, invoiceFromOrder } from "@/lib/invoice";
import { buildInvoicePdf } from "@/lib/invoicePdf";

// Admin-only: the invoice for one paid order, as a PDF, made out to the name
// and address the owner confirmed. Reads the order from Stripe; changes nothing.
//
//   POST /api/admin/orders/<sessionId>/invoice   { name, address }

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ sessionId: string }> };

const BODY = z.object({ name: z.string().trim().max(200), address: z.string().max(600) });
const SESSION_ID = z.string().regex(/^cs_[A-Za-z0-9_]+$/);

const refuse = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: Request, { params }: Ctx): Promise<Response> {
  const unauthorized = await requireAdminOrUnauthorized();
  if (unauthorized) return unauthorized;

  const sessionId = SESSION_ID.safeParse((await params).sessionId);
  const body = BODY.safeParse(await req.json().catch(() => null));
  if (!sessionId.success || !body.success) return refuse(400, "That request could not be read.");

  const detail = await getOrderDetail(sessionId.data);
  if (!detail.configured) return refuse(503, "Stripe is not connected on this site.");
  if (!detail.session) return refuse(404, "That order was not found.");

  try {
    const invoice = invoiceFromOrder(detail.session, detail.lineItems, body.data);
    const file = await buildInvoicePdf(invoice);
    return new Response(Buffer.from(file), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Korporex-invoice-${invoice.number}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof InvoiceError) return refuse(400, error.message);
    console.error("[admin-invoice]", error);
    return refuse(500, "The invoice could not be made.");
  }
}
