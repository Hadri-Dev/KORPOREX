/**
 * Search box on the admin Orders list: does an order match what was typed?
 *
 * Kept free of imports so the Orders table (a client component) and the tests
 * can both use it.
 */

export interface SearchableOrder {
  sessionId: string;
  orderRef: string | null;
  customerName: string | null;
  customerEmail: string | null;
  businessName: string | null;
}

/** Lower case, accents removed, so "andre" finds "André". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * True when every word typed appears somewhere in the order's number,
 * customer name, customer email or business name. Word order does not matter
 * ("tondro alireza" finds "Alireza Tondro"). An empty search matches all.
 */
export function orderMatchesSearch(order: SearchableOrder, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(
    [order.orderRef, order.sessionId, order.customerName, order.customerEmail, order.businessName]
      .filter(Boolean)
      .join(" "),
  );
  return words.every((word) => haystack.includes(word));
}
