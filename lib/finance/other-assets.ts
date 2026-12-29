import { type Decimal, type DecimalInput, dec, ZERO } from "./decimal";
import { convertToBase } from "./fx";

export interface OtherAssetInput {
  value: string;
  purchase_cost: string | null;
  currency: string;
}

export interface OtherAssetProfit {
  cost: Decimal;
  profit: Decimal;
  /** null, kai pirkimo suma 0: procento nuo nulio nėra. */
  percent: Decimal | null;
}

const toProfit = (cost: Decimal, value: Decimal): OtherAssetProfit => {
  const profit = value.minus(cost);
  return { cost, profit, percent: cost.gt(0) ? profit.div(cost).times(100) : null };
};

/** Pelnas pagal paskutinį įvertinimą; null, kai pirkimo suma nežinoma. */
export const otherAssetProfit = (a: OtherAssetInput): OtherAssetProfit | null =>
  a.purchase_cost === null ? null : toProfit(dec(a.purchase_cost), dec(a.value));

/** Sumos pagal valiutą. Turtas be pirkimo sumos į pelną neįtraukiamas, tik suskaičiuojamas. */
export function otherAssetTotals(assets: readonly OtherAssetInput[]) {
  const groups = new Map<string, { value: Decimal; cost: Decimal; costedValue: Decimal; withoutCost: number }>();
  for (const a of assets) {
    const g = groups.get(a.currency) ?? { value: ZERO, cost: ZERO, costedValue: ZERO, withoutCost: 0 };
    g.value = g.value.plus(a.value);
    if (a.purchase_cost === null) g.withoutCost += 1;
    else {
      g.cost = g.cost.plus(a.purchase_cost);
      g.costedValue = g.costedValue.plus(a.value);
    }
    groups.set(a.currency, g);
  }
  return [...groups].map(([currency, g]) => ({
    currency,
    value: g.value,
    withoutCost: g.withoutCost,
    ...toProfit(g.cost, g.costedValue),
  }));
}

export interface OtherAssetValuation {
  assetId: string;
  value: string;
  currency: string;
  date: string;
}

/**
 * Viso kito turto vertė ir pirkimo suma nurodytomis dienomis (surikiuotomis). Iki pirmo įvertinimo laikoma
 * pirkimo suma. null, kai tądien nieko neturėta arba trūksta valiutos kurso; cost null, kai bent vieno
 * turėto daikto pirkimo suma nežinoma.
 */
export function replayOtherAssets(input: {
  baseCurrency: string;
  assets: readonly (Omit<OtherAssetInput, "value"> & { id: string; purchased_at: string | null })[];
  valuations: readonly OtherAssetValuation[];
  rates: readonly { currency: string; rate: DecimalInput; date: string }[];
  dates: readonly string[];
}): ({ value: Decimal; cost: Decimal | null } | null)[] {
  const byDate = <T extends { date: string }>(a: T, b: T) => a.date.localeCompare(b.date);
  const rates = input.rates.toSorted(byDate);
  const valuations = input.valuations.toSorted(byDate);
  return input.dates.map((date) => {
    const known = new Map(rates.filter((r) => r.date <= date).map((r) => [r.currency, r.rate]));
    const latest = new Map(valuations.filter((v) => v.date <= date).map((v) => [v.assetId, v]));
    let value = ZERO;
    let cost: Decimal | null = ZERO;
    let owned = false;
    for (const a of input.assets) {
      const valuation = latest.get(a.id);
      const bought = a.purchased_at !== null && a.purchased_at <= date && a.purchase_cost !== null;
      if (!valuation && !bought) continue;
      if (a.purchased_at !== null && a.purchased_at > date) continue;
      owned = true;
      const worth = convertToBase(valuation?.value ?? a.purchase_cost!, valuation?.currency ?? a.currency, input.baseCurrency, known);
      const paid = a.purchase_cost === null ? null : convertToBase(a.purchase_cost, a.currency, input.baseCurrency, known);
      if (!worth) return null;
      value = value.plus(worth);
      cost = cost && paid ? cost.plus(paid) : null;
    }
    return owned ? { value, cost } : null;
  });
}

/** Pokytis nuo ankstesnio to paties daikto įvertinimo; null, kol įvertinimas tik vienas ar keitėsi valiuta. */
export function lastValueChange(valuations: readonly OtherAssetValuation[]) {
  const [last, previous] = valuations.toSorted((a, b) => b.date.localeCompare(a.date));
  if (!last || !previous || last.currency !== previous.currency) return null;
  return { since: previous.date, change: dec(last.value).minus(dec(previous.value)) };
}
