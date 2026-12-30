import { dec, ZERO, type Decimal, type DecimalInput } from "./decimal";
import { convertToBase, type Rates } from "./fx";
import type { FinanceTransaction } from "./types";

export interface CashAccount {
  id: string;
  trackCash: boolean;
  /** Sutelktinio financavimo platforma: likutis yra investicija, o ne laisvi pinigai. */
  isPlatform?: boolean;
}

/** Vartotojo patvirtintas likutis asOf dienos pabaigoje. */
export interface ManualCashBalance {
  accountId: string;
  currency: string;
  balance: DecimalInput;
  asOf: string;
}

export interface CashBalance {
  accountId: string;
  currency: string;
  balance: Decimal;
}

/** Operacijos poveikis sąskaitos pinigams operacijos valiuta. */
export function cashFlow(t: FinanceTransaction): Decimal {
  const gross = dec(t.quantity).times(dec(t.price));
  const amount = dec(t.amount);
  const fee = dec(t.fee);
  switch (t.type) {
    case "BUY":
      return gross.plus(fee).negated();
    case "SELL":
      return gross.minus(fee);
    case "DEPOSIT":
      return amount.minus(fee);
    case "WITHDRAWAL":
      return amount.plus(fee).negated();
    case "DIVIDEND":
      return amount.minus(fee).minus(dec(t.tax));
    case "FEE":
      return amount.negated();
    case "ADJUSTMENT":
      return t.assetId ? ZERO : amount;
  }
}

/**
 * Likutis = naujausias rankinis likutis + vėlesnių operacijų srautai.
 * Sąskaitose, kuriose trackCash išjungtas, galioja tik rankinis likutis.
 */
export function calculateCashBalances(
  accounts: readonly CashAccount[],
  transactions: readonly FinanceTransaction[],
  manualBalances: readonly ManualCashBalance[],
): CashBalance[] {
  const keyOf = (accountId: string, currency: string) => `${accountId}|${currency}`;
  const anchors = new Map<string, ManualCashBalance>();
  for (const balance of manualBalances) {
    const key = keyOf(balance.accountId, balance.currency);
    const current = anchors.get(key);
    if (!current || balance.asOf > current.asOf) anchors.set(key, balance);
  }

  const balances = new Map<string, CashBalance>();
  for (const [key, a] of anchors) {
    balances.set(key, { accountId: a.accountId, currency: a.currency, balance: dec(a.balance) });
  }

  const tracked = new Set(accounts.filter((a) => a.trackCash).map((a) => a.id));
  for (const t of transactions) {
    if (!tracked.has(t.accountId)) continue;
    const key = keyOf(t.accountId, t.currency);
    const anchor = anchors.get(key);
    if (anchor && t.tradeDate <= anchor.asOf) continue;
    const flow = cashFlow(t);
    if (flow.isZero()) continue;
    const current = balances.get(key);
    balances.set(key, {
      accountId: t.accountId,
      currency: t.currency,
      balance: (current?.balance ?? ZERO).plus(flow),
    });
  }
  return [...balances.values()];
}

/**
 * Sąskaitų pinigai bazine valiuta, didžiausi pirmi. Nulinės sąskaitos praleidžiamos.
 * null – bent vienai sąskaitos valiutai trūksta kurso.
 */
export function cashByAccount(
  balances: readonly CashBalance[],
  baseCurrency: string,
  rates: Rates,
): { accountId: string; value: Decimal | null }[] {
  const totals = new Map<string, Decimal | null>();
  for (const { accountId, currency, balance } of balances) {
    if (balance.isZero()) continue;
    const converted = convertToBase(balance, currency, baseCurrency, rates);
    const current = totals.get(accountId);
    totals.set(accountId, converted === null || current === null ? null : (current ?? ZERO).plus(converted));
  }
  return [...totals]
    .map(([accountId, value]) => ({ accountId, value }))
    .sort((a, b) => (b.value ?? ZERO).comparedTo(a.value ?? ZERO));
}
