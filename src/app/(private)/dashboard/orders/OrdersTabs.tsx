import Link from "next/link";
import { CheckCircle2, Clock, List, type LucideIcon } from "lucide-react";

export type OrdersFilter = "all" | "paid" | "open";

const TABS: { key: OrdersFilter; label: string; icon: LucideIcon }[] = [
  { key: "all", label: "All", icon: List },
  { key: "paid", label: "Paid", icon: CheckCircle2 },
  { key: "open", label: "Pending / abandoned", icon: Clock },
];

/** The All / Paid / Pending links on the Orders list: pills, the open one solid green. */
export function OrdersTabs({ active }: { active: OrdersFilter }) {
  return (
    <nav aria-label="Orders by payment status" className="flex flex-wrap gap-3">
      {TABS.map((tab) => {
        const on = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.key === "all" ? "/dashboard/orders" : `/dashboard/orders?status=${tab.key}`}
            aria-current={on ? "page" : undefined}
            className={`inline-flex items-center gap-2 rounded-full border-2 px-5 py-2.5 text-sm font-semibold transition-colors ${
              on
                ? "border-navy-900 bg-navy-900 text-white shadow-sm"
                : "border-gray-300 bg-white text-gray-800 hover:border-navy-900 hover:text-navy-900"
            }`}
          >
            <tab.icon className="h-4 w-4" aria-hidden="true" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
