// Calls one of the dashboard's own /api/admin routes and turns a failed reply
// into an Error carrying the message the route sent, ready to show the owner.
// A FormData body (a file upload) is sent as it is; anything else goes as JSON.
export async function call(url: string, method: string, body?: unknown): Promise<Record<string, unknown>> {
  const isForm = body instanceof FormData;
  const res = await fetch(url, {
    method,
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : `Request failed (${res.status})`);
  return json;
}
