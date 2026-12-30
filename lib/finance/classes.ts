import { dec, ZERO, type Decimal, type DecimalInput } from "./decimal";
import { convertToBase } from "./fx";
import { holdingsOn, sortTransactions, type Holding } from "./positions";
import { applyTradePrices, preferNewer } from "./prices";
import type { PortfolioSummary } from "./summary";
import type { AssetType, FinanceTransaction, QuotedPrice } from "./types";

/** Klasės, kurių vertės istorija žinoma. */
export type ClassKey = AssetType | "CASH" | "LOAN" | "OTHER";

/** Trūksta tų klasių, kurių bent vienos pozicijos įvertinti negalima. */
export type ClassTotals = Partial<Record<AssetType, { value: Decimal; cost: Decimal }>>;

function totalByClass(
  holdings: readonly Holding[],
  typeOf: ReadonlyMap<string, AssetType>,
  valueOf: (holding: Holding) => Decimal | null,
): ClassTotals {
  const totals: ClassTotals = {};
  const unknown = new Set<AssetType>();
  for (const holding of holdings) {
    const type = typeOf.get(holding.assetId);
    if (!type) throw new Error(`Nežinomas turtas ${holding.assetId}`);
    const value = holding.quantity.isZero() ? ZERO : valueOf(holding);
    if (!value) {
      unknown.add(type);
      continue;
    }
    const total = totals[type] ?? { value: ZERO, cost: ZERO };
    totals[type] = { value: total.value.plus(value), cost: total.cost.plus(holding.costBasis) };
  }
  for (const type of unknown) delete totals[type];
  return totals;
}

/** Suvestinės vertė ir savikaina pagal turto klasę. */
export function classesOf(summary: PortfolioSummary, typeOf: ReadonlyMap<string, AssetType>): ClassTotals {
  const values = new Map(summary.positions.map((p) => [p.assetId, p.marketValue]));
  return totalByClass(summary.positions, typeOf, (h) => values.get(h.assetId) ?? null);
}

/** Eina per surikiuotus įrašus ir kiekvienai dienai palieka naujausią iki jos žinomą reikšmę. */
function latestUntil<T extends { date: string }>(rows: readonly T[], keyOf: (row: T) => string) {
  const sorted = rows.toSorted((a, b) => a.date.localeCompare(b.date));
  const latest = new Map<string, T>();
  let next = 0;
  return (date: string): ReadonlyMap<string, T> => {
    for (; next < sorted.length && sorted[next]!.date <= date; next += 1) latest.set(keyOf(sorted[next]!), sorted[next]!);
    return latest;
  };
}

/**
 * Klasių vertės nurodytomis dienomis taip, kaip jas tądien rodė apžvalga: kiekvienam turtui imama
 * naujausia iki tos dienos žinoma kaina ir kursas. Dienos turi būti surikiuotos.
 */
export function replayClasses(input: {
  baseCurrency: string;
  assets: readonly { id: string; type: AssetType }[];
  transactions: readonly FinanceTransaction[];
  prices: readonly (QuotedPrice & { assetId: string })[];
  rates: readonly { currency: string; rate: DecimalInput; date: string }[];
  dates: readonly string[];
}): ClassTotals[] {
  const typeOf = new Map(input.assets.map((a) => [a.id, a.type]));
  const quotesUntil = latestUntil(input.prices, (p) => p.assetId);
  const ratesUntil = latestUntil(input.rates, (r) => r.currency);
  const holdings = holdingsOn(input.transactions, input.dates);
  const sorted = sortTransactions(input.transactions);
  const tradePrices = new Map<string, QuotedPrice>();
  let from = 0;

  return input.dates.map((date, i) => {
    let to = from;
    while (to < sorted.length && sorted[to]!.tradeDate <= date) to += 1;
    applyTradePrices(tradePrices, sorted.slice(from, to));
    from = to;
    const prices = preferNewer(quotesUntil(date), tradePrices);
    const rates = new Map([...ratesUntil(date)].map(([currency, r]) => [currency, r.rate]));
    return totalByClass(holdings[i]!, typeOf, ({ assetId, quantity }) => {
      const quote = prices.get(assetId);
      return quote ? convertToBase(quantity.times(dec(quote.price)), quote.currency, input.baseCurrency, rates) : null;
    });
  });
}
