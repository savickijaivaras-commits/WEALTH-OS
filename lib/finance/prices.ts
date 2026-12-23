import type { FinanceTransaction, QuotedPrice } from "./types";
import { sortTransactions } from "./positions";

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
  for (const t of sortTransactions(transactions)) {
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

  const resolved = new Map(quotes);
  for (const [assetId, trade] of tradePrices) {
    const quote = quotes.get(assetId);
    if (!quote || trade.date > quote.date) resolved.set(assetId, trade);
  }
  return resolved;
}
