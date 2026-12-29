import type { FinanceTransaction, QuotedPrice } from "./types";
import { sortTransactions } from "./positions";

/** Papildo paskutinių sandorių kainas. Operacijos turi būti surikiuotos sortTransactions tvarka. */
export function applyTradePrices(tradePrices: Map<string, QuotedPrice>, sorted: readonly FinanceTransaction[]): void {
  for (const t of sorted) {
    if (!t.assetId) continue;
    if ((t.type === "BUY" || t.type === "SELL") && t.price !== null) {
      tradePrices.set(t.assetId, {
        price: t.price,
        currency: t.currency,
        date: t.tradeDate,
        source: "TRADE",
      });
    } else if (t.type === "ADJUSTMENT") {
      tradePrices.delete(t.assetId);
    }
  }
}

/** Sandorio kaina naudojama tik tada, kai įrašytos kainos nėra arba ji senesnė. */
export function preferNewer(
  quotes: ReadonlyMap<string, QuotedPrice>,
  tradePrices: ReadonlyMap<string, QuotedPrice>,
): Map<string, QuotedPrice> {
  const resolved = new Map(quotes);
  for (const [assetId, trade] of tradePrices) {
    const quote = quotes.get(assetId);
    if (!quote || trade.date > quote.date) resolved.set(assetId, trade);
  }
  return resolved;
}

/**
 * Naujausia žinoma kaina kiekvienam turtui. Jei kaina neįvesta arba senesnė už
 * paskutinį sandorį, naudojama to sandorio kaina (source = TRADE).
 * Po kiekio korekcijos (pvz., akcijų padalijimo) senesnė sandorio kaina nebegalioja.
 */
export function resolvePrices(
  transactions: readonly FinanceTransaction[],
  quotes: ReadonlyMap<string, QuotedPrice>,
): Map<string, QuotedPrice> {
  const tradePrices = new Map<string, QuotedPrice>();
  applyTradePrices(tradePrices, sortTransactions(transactions));
  return preferNewer(quotes, tradePrices);
}
