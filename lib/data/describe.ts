import { dec } from "@/lib/finance";
import { formatMoney, formatPrice, formatQuantity } from "@/lib/format";
import type { TransactionRow } from "./queries";

/** Operacijos suma ir, jei yra, kiekis × kaina. */
export function describeTransaction(t: TransactionRow): { main: string; detail: string | null } {
  if (t.quantity !== null && t.price !== null) {
    return {
      main: formatMoney(dec(t.quantity).times(dec(t.price)).toString(), t.currency),
      detail: `${formatQuantity(t.quantity)} × ${formatPrice(t.price, t.currency)}`,
    };
  }
  if (t.quantity !== null) return { main: `${formatQuantity(t.quantity)} vnt.`, detail: null };
  return { main: formatMoney(t.amount ?? "0", t.currency), detail: null };
}
