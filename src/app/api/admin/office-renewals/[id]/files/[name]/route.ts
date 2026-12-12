import { NextResponse } from "next/server";
import { getClient } from "@/lib/officeRenewals";
import { clientFileDownloadUrl, deleteClientFile } from "@/lib/officeFiles";
import { failResponse, guardSupabaseAdmin } from "../../../../guard";

// Admin-only: one document attached to a Registered Office client.
//
//   GET    /api/admin/office-renewals/<id>/files/<name>   open the file
//   DELETE /api/admin/office-renewals/<id>/files/<name>   remove it
//
// GET redirects to a signed URL that expires within a minute, so a link
// copied out of the dashboard is useless without the admin session.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; name: string }> };

export async function GET(_req: Request, { params }: Ctx): Promise<Response> {
  const blocked = await guardSupabaseAdmin();
  if (blocked) return blocked;
  const { id, name } = await params;
  try {
    if (!(await getClient(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
    const url = await clientFileDownloadUrl(id, name);
    if (!url) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.redirect(url, 307);
  } catch (err) {
    return failResponse("admin/office-renewals/files/name", err);
  }
}

export async function DELETE(_req: Request, { params }: Ctx): Promise<Response> {
  const blocked = await guardSupabaseAdmin();
  if (blocked) return blocked;
  const { id, name } = await params;
  try {
    if (!(await getClient(id))) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (!(await deleteClientFile(id, name))) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failResponse("admin/office-renewals/files/name", err);
  }
}
