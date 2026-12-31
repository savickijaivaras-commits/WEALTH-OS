import { dec, sum, ZERO, type Decimal, type DecimalInput } from "./decimal";
import { convertToBase } from "./fx";
import { isInterest } from "./loans";
import type { FinanceTransaction, Position, Valuation } from "./types";

export interface MissingValuation {
  assetId: string;
  reason: "PRICE" | "FX_RATE";
}

export interface PortfolioValue {
  /** Pozicijų, kurių kaina ir kursas žinomi, vertė. */
  value: Decimal;
  byAsset: Map<string, Decimal>;
  /** Pozicijos, kurių įvertinti negalima; jos į sumą neįtrauktos. */
  missing: MissingValuation[];
}

export function calculatePortfolioValue(
  positions: readonly Position[],
  valuation: Valuation,
): PortfolioValue {
  const byAsset = new Map<string, Decimal>();
  const missing: MissingValuation[] = [];

  for (const { assetId, quantity } of positions) {
    if (quantity.isZero()) continue;
    const quote = valuation.prices.get(assetId);
    if (!quote) {
      missing.push({ assetId, reason: "PRICE" });
      continue;
    }
    const value = convertToBase(
      quantity.times(dec(quote.price)),
      quote.currency,
      valuation.baseCurrency,
      valuation.rates,
    );
    if (value) byAsset.set(assetId, value);
    else missing.push({ assetId, reason: "FX_RATE" });
  }
  return { value: sum(byAsset.values()), byAsset, missing };
}

/** Investuotas kapitalas – šiuo metu turimų vienetų savikaina, ne sąskaitos papildymai. */
export function calculateInvestedCapital(positions: readonly Position[]): Decimal {
  return sum(positions.map((p) => p.costBasis));
}

/** Skaičiuojama tik pozicijoms, kurių rinkos vertė žinoma. */
export function calculateUnrealizedPnL(
  positions: readonly Position[],
  valuation: Valuation,
): { value: Decimal; byAsset: Map<string, Decimal> } {
  const { byAsset: values } = calculatePortfolioValue(positions, valuation);
  const byAsset = new Map<string, Decimal>();
  for (const { assetId, costBasis } of positions) {
    const value = values.get(assetId);
    if (value) byAsset.set(assetId, value.minus(costBasis));
  }
  return { value: sum(byAsset.values()), byAsset };
}

export interface CurrencySplit {
  currency: string;
  /** Nerealizuotas pelnas pirkimo valiuta – toks, kokį rodo brokeris. */
  local: Decimal;
  localPercent: Decimal | null;
  /** Kainos pokyčio dalis dabartiniu kursu, bazine valiuta. */
  price: Decimal;
  /** Likusi dalis – valiutos kurso pokytis nuo pirkimo. */
  fx: Decimal;
}

/**
 * Užsienio valiuta pirktos pozicijos nerealizuotas pelnas, padalytas į kainos ir valiutos dalis (jų suma – visas pelnas).
 * null – pirkta bazine ar keliomis valiutomis, kaina kita valiuta arba vertė nežinoma.
 */
export function splitCurrencyEffect(
  p: Pick<Position, "quantity" | "averageCostLocal"> & {
    quote: { price: DecimalInput; currency: string } | null;
    marketValue: Decimal | null;
    unrealizedPnL: Decimal | null;
  },
  baseCurrency: string,
): CurrencySplit | null {
  const cost = p.averageCostLocal;
  if (!cost || cost.currency === baseCurrency || p.quote?.currency !== cost.currency || !p.marketValue || !p.unrealizedPnL) return null;
  const localValue = p.quantity.times(dec(p.quote.price));
  if (localValue.isZero()) return null;
  const localCost = p.quantity.times(cost.value);
  const local = localValue.minus(localCost);
  const price = local.times(p.marketValue).div(localValue);
  return {
    currency: cost.currency,
    local,
    localPercent: localCost.gt(0) ? local.div(localCost).times(100) : null,
    price,
    fx: p.unrealizedPnL.minus(price),
  };
}

export function calculateRealizedPnL(positions: readonly Position[]): Decimal {
  return sum(positions.map((p) => p.realizedPnL));
}

/** IBKR ataskaitos palūkanos („USD Credit Interest for Jun-2026“) ir premija už pakviestą draugą. */
const OTHER_INCOME = /^[A-Z]{3} .*\bInterest\b|^REFERRER CREDIT\b/;

/** Dividendai po mokesčių, palūkanos bei premijos ir atskiri mokesčiai (BUY/SELL komisiniai jau įskaityti į savikainą ir pelną). */
export function calculateIncomeAndFees(transactions: readonly FinanceTransaction[]): {
  dividends: Decimal;
  otherIncome: Decimal;
  fees: Decimal;
} {
  let dividends = ZERO;
  let otherIncome = ZERO;
  let fees = ZERO;
  for (const t of transactions) {
    const fx = dec(t.fxRate);
    if (t.type === "DIVIDEND") {
      dividends = dividends.plus(dec(t.amount).minus(dec(t.tax)).minus(dec(t.fee)).times(fx));
    } else if (isInterest(t) || (t.type === "ADJUSTMENT" && !t.assetId && OTHER_INCOME.test(t.note ?? ""))) {
      otherIncome = otherIncome.plus(dec(t.amount).times(fx));
    } else if (t.type === "FEE") {
      fees = fees.plus(dec(t.amount).times(fx));
    } else if (t.type === "DEPOSIT" || t.type === "WITHDRAWAL") {
      fees = fees.plus(dec(t.fee).times(fx));
    }
  }
  return { dividends, otherIncome, fees };
}

/** Įmokos − išėmimai. Tai nėra pelnas, todėl į grąžą neįtraukiama. */
export function calculateNetContributions(transactions: readonly FinanceTransaction[]): Decimal {
  return sum(
    transactions
      .filter((t) => t.type === "DEPOSIT" || t.type === "WITHDRAWAL")
      .map((t) => dec(t.amount).times(dec(t.fxRate)).times(t.type === "DEPOSIT" ? 1 : -1)),
  );
}

export function calculateTotalReturn(parts: {
  unrealizedPnL: Decimal;
  realizedPnL: Decimal;
  dividends: Decimal;
  otherIncome: Decimal;
  fees: Decimal;
  totalPurchased: Decimal;
}): { value: Decimal; percent: Decimal | null } {
  const value = parts.unrealizedPnL
    .plus(parts.realizedPnL)
    .plus(parts.dividends)
    .plus(parts.otherIncome)
    .minus(parts.fees);
  return {
    value,
    percent: parts.totalPurchased.gt(0) ? value.div(parts.totalPurchased).times(100) : null,
  };
}

export function calculateNetWorth(parts: {
  portfolioValue: Decimal;
  cash: Decimal;
  loans: Decimal;
  otherAssets: Decimal;
  liabilities: Decimal;
}): Decimal {
  return parts.portfolioValue.plus(parts.cash).plus(parts.loans).plus(parts.otherAssets).minus(parts.liabilities);
}

export interface AllocationSlice<K extends string> {
  key: K;
  value: Decimal;
  percent: Decimal;
}

/** Turto struktūra. Neigiamos ir nulinės vertės (pvz., pereikvota sąskaita) į paskirstymą neįeina. */
export function calculateAssetAllocation<K extends string>(
  items: readonly { key: K; value: Decimal }[],
): AllocationSlice<K>[] {
  const totals = new Map<K, Decimal>();
  for (const { key, value } of items) totals.set(key, (totals.get(key) ?? ZERO).plus(value));
  const positive = [...totals].filter(([, value]) => value.gt(0));
  const total = sum(positive.map(([, value]) => value));
  return positive.map(([key, value]) => ({ key, value, percent: value.div(total).times(100) }));
}
