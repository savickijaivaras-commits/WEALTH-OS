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
  /** Savikaina pirkimo valiuta; currency null – savikainos dar nėra, mixed – valiutos skiriasi. */
  local: { cost: Decimal; currency: string | null; mixed: boolean };
  realized: Decimal;
  purchased: Decimal;
}

const emptyLocal = (): State["local"] => ({ cost: ZERO, currency: null, mixed: false });

function addLocalCost(state: State, amount: Decimal, currency: string): void {
  if (amount.isZero()) return;
  const { local } = state;
  local.mixed ||= local.currency !== null && local.currency !== currency;
  local.currency = currency;
  local.cost = local.cost.plus(amount);
}

export type Holding = Pick<Position, "assetId" | "quantity" | "costBasis">;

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
  applyTransactions(states, sortTransactions(transactions));

  return [...states].map(([assetId, s]) => ({
    assetId,
    quantity: s.quantity,
    costBasis: s.cost,
    averageCost: s.quantity.isZero() ? ZERO : s.cost.div(s.quantity),
    averageCostLocal:
      s.quantity.isZero() || s.local.mixed || !s.local.currency
        ? null
        : { value: s.local.cost.div(s.quantity), currency: s.local.currency },
    realizedPnL: s.realized,
    totalPurchased: s.purchased,
  }));
}

/** Turimi kiekiai ir savikaina kiekvienos nurodytos dienos pabaigoje. Dienos turi būti surikiuotos. */
export function holdingsOn(transactions: readonly FinanceTransaction[], dates: readonly string[]): Holding[][] {
  const sorted = sortTransactions(transactions);
  const states = new Map<string, State>();
  let from = 0;
  return dates.map((date) => {
    let to = from;
    while (to < sorted.length && sorted[to]!.tradeDate <= date) to += 1;
    applyTransactions(states, sorted.slice(from, to));
    from = to;
    return [...states].map(([assetId, s]) => ({ assetId, quantity: s.quantity, costBasis: s.cost }));
  });
}

function applyTransactions(states: Map<string, State>, sorted: readonly FinanceTransaction[]): void {
  for (const t of sorted) {
    if (!t.assetId || (t.type !== "BUY" && t.type !== "SELL" && t.type !== "ADJUSTMENT")) continue;

    let state = states.get(t.assetId);
    if (!state) {
      state = { quantity: ZERO, cost: ZERO, local: emptyLocal(), realized: ZERO, purchased: ZERO };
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
      addLocalCost(state, gross.plus(dec(t.fee)), t.currency);
    } else if (t.type === "SELL") {
      if (quantity.gt(state.quantity)) throw new InsufficientQuantityError(t.assetId, t.tradeDate);
      const isFullSale = quantity.eq(state.quantity);
      const soldCost = isFullSale ? state.cost : state.cost.times(quantity).div(state.quantity);
      const proceeds = gross.minus(dec(t.fee)).times(fx);
      state.realized = state.realized.plus(proceeds.minus(soldCost));
      state.local.cost = state.local.cost.times(state.quantity.minus(quantity)).div(state.quantity);
      if (isFullSale) state.local = emptyLocal();
      state.quantity = state.quantity.minus(quantity);
      state.cost = state.cost.minus(soldCost);
    } else {
      state.quantity = state.quantity.plus(quantity);
      if (state.quantity.isNegative()) throw new InsufficientQuantityError(t.assetId, t.tradeDate);
      state.cost = state.cost.plus(dec(t.amount).times(fx));
      addLocalCost(state, dec(t.amount), t.currency);
      if (state.quantity.isZero() || state.cost.isNegative()) {
        state.realized = state.realized.minus(state.cost);
        state.cost = ZERO;
        state.local = emptyLocal();
      }
    }
  }
}
