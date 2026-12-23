"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MoreVertical, Trash2, Tag, Loader2, Search, X } from "lucide-react";
import { formatCurrency, formatRelative, type OrderSummary } from "@/lib/dashboardData";
import { shortTrafficSource } from "@/lib/attribution";
import { orderMatchesSearch } from "@/lib/orderSearch";
import {
  ADMIN_ORDER_STATUSES,
  ADMIN_ORDER_STATUS_LABELS,
  type AdminOrderStatus,
} from "@/lib/orderOverrides";

interface OrdersTableProps {
  orders: OrderSummary[];
  /** Search text carried in the page address (?q=), so Back returns to the same results. */
  initialQuery?: string;
  /** The All / Paid / Pending links, drawn by the page. */
  tabs?: ReactNode;
  /** The "Paid orders by source" box, drawn by the page. */
  summary?: ReactNode;
}

export function OrdersTable({
  orders: allOrders,
  initialQuery = "",
  tabs = null,
  summary = null,
}: OrdersTableProps) {
  const [query, setQuery] = useState(initialQuery);
  const orders = useMemo(
    () => allOrders.filter((order) => orderMatchesSearch(order, query)),
    [allOrders, query],
  );
  const searching = query.trim() !== "";

  function onSearch(next: string) {
    setQuery(next);
    // Keep the search in the address without reloading the list, so opening an
    // order and pressing Back shows the same results.
    const url = new URL(window.location.href);
    if (next.trim()) url.searchParams.set("q", next);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-6">
      {tabs}

      <div className="rounded-lg bg-navy-900 px-5 py-4 shadow-sm">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-base font-semibold text-white">Find an order</h2>
          {searching ? (
            <p className="whitespace-nowrap text-sm font-medium text-navy-100" aria-live="polite">
              {orders.length} of {allOrders.length} orders
            </p>
          ) : null}
        </div>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-navy-900" />
          <input
            type="text"
            value={query}
            onChange={(e) => onSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onSearch("");
            }}
            placeholder="Search by order number or customer name…"
            aria-label="Search orders by order number or customer name"
            className="w-full rounded-lg border-2 border-white bg-white py-3 pl-12 pr-11 text-base text-gray-900 shadow-sm placeholder:text-gray-500 focus:outline-none focus:ring-4 focus:ring-gold-400"
          />
          {searching ? (
            <button
              type="button"
              onClick={() => onSearch("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>
        <p className="mt-2 text-xs text-navy-100">
          Type an order number, a customer&rsquo;s name or email, or a business name.
        </p>
      </div>

      {summary}

      {orders.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white py-14 text-center shadow-sm">
          <Search className="mx-auto h-9 w-9 text-gray-300" />
          <p className="mt-3 text-sm font-medium text-gray-700">
            No orders match &ldquo;{query.trim()}&rdquo;
          </p>
          <p className="mt-1 text-sm text-gray-500">
            Check the spelling, or try part of the order number or the customer&rsquo;s email.
          </p>
        </div>
      ) : (
        <OrdersGrid orders={orders} />
      )}
    </div>
  );
}

function OrdersGrid({ orders }: { orders: OrderSummary[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            <Th>Order</Th>
            <Th>Customer</Th>
            <Th>Business</Th>
            <Th>Source</Th>
            <Th>Status</Th>
            <Th align="right">Amount</Th>
            <Th align="right">Created</Th>
            <th
              scope="col"
              className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500"
            >
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {orders.map((order) => (
            <OrderRow key={order.sessionId} order={order} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrderRow({ order }: { order: OrderSummary }) {
  return (
    <tr className="hover:bg-gray-50">
      <Td>
        <Link
          href={`/dashboard/orders/${order.sessionId}`}
          className="font-medium text-navy-900 hover:underline"
        >
          {order.orderRef ?? order.sessionId.slice(-10)}
        </Link>
        {order.source !== "incorporate" ? (
          <p className="text-xs text-gray-500">
            {order.source === "legal-consult"
              ? "Legal consultation"
              : (order.serviceLabel ?? "Other")}
          </p>
        ) : null}
      </Td>
      <Td>
        <div className="text-sm text-gray-900">{order.customerName ?? "—"}</div>
        <div className="text-xs text-gray-500">{order.customerEmail ?? ""}</div>
      </Td>
      <Td>
        <div className="text-sm text-gray-900">{order.businessName ?? "—"}</div>
        <div className="text-xs text-gray-500">
          {[order.jurisdiction, order.pkg].filter(Boolean).join(" · ")}
        </div>
      </Td>
      <Td>
        <span
          className="text-sm text-gray-700"
          title={order.trafficSource ?? "Placed before source tracking"}
        >
          {order.trafficSource ? shortTrafficSource(order.trafficSource) : "—"}
        </span>
      </Td>
      <Td>
        <div className="flex flex-col items-start gap-1">
          <StripeStatusPill paymentStatus={order.paymentStatus} status={order.status} />
          {order.adminStatus ? <AdminStatusPill status={order.adminStatus} /> : null}
        </div>
      </Td>
      <Td align="right">
        <span className="font-medium text-navy-900">
          {formatCurrency(order.amountTotal, order.currency)}
        </span>
      </Td>
      <Td align="right">
        <span className="text-xs text-gray-500">{formatRelative(order.createdAt)}</span>
      </Td>
      <td className="px-3 py-3 text-right">
        <RowActions sessionId={order.sessionId} currentAdminStatus={order.adminStatus} />
      </td>
    </tr>
  );
}

/** Room the tallest row menu (the status list) needs, in pixels. */
const MENU_ROOM = 250;

type MenuPlace = { right: number; top: number } | { right: number; bottom: number };

function RowActions({
  sessionId,
  currentAdminStatus,
}: {
  sessionId: string;
  currentAdminStatus: AdminOrderStatus | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // The menu is placed against the window, not the table: the table clips
  // anything that sticks out of it (for its rounded corners), and a search can
  // leave a single row with no room for a menu above or below it.
  const [place, setPlace] = useState<MenuPlace | null>(null);
  const [submenu, setSubmenu] = useState<"root" | "modify">("root");
  const [pending, setPending] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClickAway(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setSubmenu("root");
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        setSubmenu("root");
      }
    }
    // The menu does not follow the row, so close it when the page moves.
    function onMove() {
      setOpen(false);
      setSubmenu("root");
    }
    document.addEventListener("mousedown", onClickAway);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("mousedown", onClickAway);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  function toggle(button: HTMLButtonElement) {
    setSubmenu("root");
    if (open) {
      setOpen(false);
      return;
    }
    const box = button.getBoundingClientRect();
    const right = window.innerWidth - box.right;
    // Open downward unless the window has no room below but does above.
    const below = window.innerHeight - box.bottom;
    setPlace(
      below < MENU_ROOM && box.top > below
        ? { right, bottom: window.innerHeight - box.top + 4 }
        : { right, top: box.bottom + 4 },
    );
    setOpen(true);
  }

  async function patch(body: { adminStatus?: AdminOrderStatus | null; deleted?: boolean }) {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/orders/${sessionId}/override`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        alert(`Update failed: ${data.error ?? res.statusText}`);
        return;
      }
      setOpen(false);
      setSubmenu("root");
      router.refresh();
    } catch (err) {
      alert(`Update failed: ${(err as Error).message}`);
    } finally {
      setPending(false);
    }
  }

  function onDelete() {
    if (!confirm("Hide this order from your dashboard? This does not refund or affect Stripe.")) {
      return;
    }
    patch({ deleted: true });
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={(e) => toggle(e.currentTarget)}
        className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
        aria-label="Row actions"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={pending}
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreVertical className="h-4 w-4" />}
      </button>

      {open && place ? (
        <div
          role="menu"
          style={place}
          className="fixed z-30 w-56 rounded-md border border-gray-200 bg-white text-left shadow-lg ring-1 ring-black/5"
        >
          {submenu === "root" ? (
            <div className="py-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => setSubmenu("modify")}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
              >
                <Tag className="h-4 w-4 text-gray-400" />
                Modify
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={onDelete}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            </div>
          ) : (
            <div className="py-1">
              <div className="border-b border-gray-100 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">
                Set status
              </div>
              {ADMIN_ORDER_STATUSES.map((status) => {
                const active = status === currentAdminStatus;
                return (
                  <button
                    key={status}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => patch({ adminStatus: status })}
                    className={
                      active
                        ? "flex w-full items-center gap-2 bg-navy-50 px-3 py-2 text-left text-sm font-medium text-navy-900"
                        : "flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                    }
                  >
                    {ADMIN_ORDER_STATUS_LABELS[status]}
                  </button>
                );
              })}
              {currentAdminStatus ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => patch({ adminStatus: null })}
                  className="mt-1 flex w-full items-center gap-2 border-t border-gray-100 px-3 py-2 text-left text-xs text-gray-500 hover:bg-gray-50"
                >
                  Clear admin status
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Th({ children, align }: { children: React.ReactNode; align?: "right" }) {
  return (
    <th
      scope="col"
      className={
        align === "right"
          ? "px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500"
          : "px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500"
      }
    >
      {children}
    </th>
  );
}

function Td({ children, align }: { children: React.ReactNode; align?: "right" }) {
  return (
    <td className={align === "right" ? "px-5 py-3 text-right" : "px-5 py-3 text-left"}>
      {children}
    </td>
  );
}

function StripeStatusPill({
  paymentStatus,
  status,
}: {
  paymentStatus: string;
  status: string | null;
}) {
  if (paymentStatus === "paid") {
    return (
      <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
        Paid
      </span>
    );
  }
  if (status === "expired") {
    return (
      <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
        Expired
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
      Pending
    </span>
  );
}

function AdminStatusPill({ status }: { status: AdminOrderStatus }) {
  const styles: Record<AdminOrderStatus, string> = {
    transaction_approved: "bg-emerald-100 text-emerald-800",
    money_received: "bg-blue-100 text-blue-800",
    money_not_received: "bg-red-100 text-red-800",
    pending_approval: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {ADMIN_ORDER_STATUS_LABELS[status]}
    </span>
  );
}
