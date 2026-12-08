import { NextResponse } from "next/server";
import { requireAdminOrUnauthorized } from "@/lib/adminApiAuth";
import { isSupabaseConfigured } from "@/lib/supabase";

// Shared entry check and error reply for every admin Office Renewals route.
// Middleware does not cover /api/*, so each handler calls this first.

export async function guardOfficeAdmin(): Promise<Response | null> {
  const unauthorized = await requireAdminOrUnauthorized();
  if (unauthorized) return unauthorized;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured on this environment" }, { status: 503 });
  }
  return null;
}

export function failResponse(tag: string, err: unknown): Response {
  console.error(`[${tag}]`, err);
  return NextResponse.json({ error: err instanceof Error ? err.message : "failed" }, { status: 500 });
}
