import { type Decimal, dec, ZERO } from "./decimal";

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
