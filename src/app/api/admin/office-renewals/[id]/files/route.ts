import { NextResponse } from "next/server";
import { z } from "zod";
import { getClient } from "@/lib/officeRenewals";
import { OFFICE_FILES_BUCKET, createUploadTicket, listClientFiles } from "@/lib/officeFiles";
import { failResponse, guardSupabaseAdmin } from "../../../guard";

// Admin-only: documents attached to one Registered Office client.
//
//   GET  /api/admin/office-renewals/<id>/files   list the client's files
//   POST /api/admin/office-renewals/<id>/files   { fileName, size } -> upload ticket
//
// POST does not receive the file. It returns a one-time ticket and the browser
// uploads straight to Supabase Storage with it.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const TICKET_REQUEST = z.object({
  fileName: z.string().trim().min(1).max(300),
  size: z.number().int().nonnegative(),
});

export async function GET(_req: Request, { params }: Ctx): Promise<Response> {
  const blocked = await guardSupabaseAdmin();
  if (blocked) return blocked;
  const { id } = await params;
  try {
    if (!(await getClient(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ files: await listClientFiles(id) });
  } catch (err) {
    return failResponse("admin/office-renewals/files", err);
  }
}

export async function POST(req: Request, { params }: Ctx): Promise<Response> {
  const blocked = await guardSupabaseAdmin();
  if (blocked) return blocked;
  const { id } = await params;

  let body: z.infer<typeof TICKET_REQUEST>;
  try {
    body = TICKET_REQUEST.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }

  try {
    if (!(await getClient(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
    const ticket = await createUploadTicket(id, body.fileName, body.size);
    if (!ticket.ok) return NextResponse.json({ error: ticket.error }, { status: 400 });
    return NextResponse.json({
      bucket: OFFICE_FILES_BUCKET,
      path: ticket.path,
      token: ticket.token,
      contentType: ticket.contentType,
    });
  } catch (err) {
    return failResponse("admin/office-renewals/files", err);
  }
}
