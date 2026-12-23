import { dec, ZERO, type Decimal } from "./decimal";
import type { FinanceTransaction, Position } from "./types";

export class InsufficientQuantityError extends Error {
  constructor(
    readonly assetId: string,
    readonly tradeDate: string,
  ) {
    super(`Parduodama daugiau vienetų, nei turima (${assetId}, ${tradeDate})`);
    this.name = "InsufficientQuantityError";
  }
}

const reducesQuantity = (t: FinanceTransaction) =>
  t.type === "SELL" || (t.type === "ADJUSTMENT" && dec(t.quantity).isNegative());

/** Data → didinančios operacijos → mažinančios → įrašymo tvarka. Tą pačią tvarką naudoja DB trigeris. */
export function sortTransactions(transactions: readonly FinanceTransaction[]): FinanceTransaction[] {
  return [...transactions].sort(
    (a, b) =>
      a.tradeDate.localeCompare(b.tradeDate) ||
      Number(reducesQuantity(a)) - Number(reducesQuantity(b)) ||
      a.seq - b.seq,
  );
}

interface State {
  quantity: Decimal;
  cost: Decimal;
  realized: Decimal;
  purchased: Decimal;
}

/**
 * Pozicijos vidutinės svertinės savikainos metodu, viso portfelio lygiu.
 *
 * - BUY: savikaina didėja kiekis × kaina + komisiniai.
 * - SELL: realizuotas pelnas = (kiekis × kaina − komisiniai) − parduotos dalies vidutinė savikaina.
 * - ADJUSTMENT: keičia kiekį, savikaina lieka (akcijų padalijimas, korekcija);
 *   nurodyta suma papildomai koreguoja savikainą. Nurašius visą kiekį,
 *   likusi savikaina tampa realizuotu nuostoliu.
 */
export function calculatePositions(transactions: readonly FinanceTransaction[]): Position[] {
  const states = new Map<string, State>();

  for (const t of sortTransactions(transactions)) {
    if (!t.assetId || (t.type !== "BUY" && t.type !== "SELL" && t.type !== "ADJUSTMENT")) continue;

    let state = states.get(t.assetId);
    if (!state) {
      state = { quantity: ZERO, cost: ZERO, realized: ZERO, purchased: ZERO };
      states.set(t.assetId, state);
    }
    const quantity = dec(t.quantity);
    const fx = dec(t.fxRate);
    const gross = quantity.times(dec(t.price));

    if (t.type === "BUY") {
      const cost = gross.plus(dec(t.fee)).times(fx);
      state.quantity = state.quantity.plus(quantity);
      state.cost = state.cost.plus(cost);
      state.purchased = state.purchased.plus(cost);
    } else if (t.type === "SELL") {
      if (quantity.gt(state.quantity)) throw new InsufficientQuantityError(t.assetId, t.tradeDate);
      const isFullSale = quantity.eq(state.quantity);
      const soldCost = isFullSale ? state.cost : state.cost.times(quantity).div(state.quantity);
      const proceeds = gross.minus(dec(t.fee)).times(fx);
      state.realized = state.realized.plus(proceeds.minus(soldCost));
      state.quantity = state.quantity.minus(quantity);
      state.cost = state.cost.minus(soldCost);
    } else {
      state.quantity = state.quantity.plus(quantity);
      if (state.quantity.isNegative()) throw new InsufficientQuantityError(t.assetId, t.tradeDate);
      state.cost = state.cost.plus(dec(t.amount).times(fx));
      if (state.quantity.isZero() || state.cost.isNegative()) {
        state.realized = state.realized.minus(state.cost);
        state.cost = ZERO;
      }
    }
  }

  return [...states].map(([assetId, s]) => ({
    assetId,
    quantity: s.quantity,
    costBasis: s.cost,
    averageCost: s.quantity.isZero() ? ZERO : s.cost.div(s.quantity),
    realizedPnL: s.realized,
    totalPurchased: s.purchased,
  }));
}
