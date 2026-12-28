import { addDays } from "@/lib/dates";
import { calculateCashBalances, dec, ZERO, type Decimal, type FinanceTransaction, type ManualCashBalance } from "@/lib/finance";
import type { BrokerStatement } from "./types";

type StoredTransaction = FinanceTransaction & { importKey: string | null };

export interface StatementComparison {
  /** Kiekiai laikotarpio pradžioje nesutampa: trūksta ankstesnės ataskaitos. */
  gap: string | null;
  /** To paties laikotarpio operacijos, kurių naujoje ataskaitoje nėra. Mažinančios kiekį – pirmos. */
  outdatedIds: string[];
}

const signedQuantity = (t: FinanceTransaction): Decimal => {
  if (t.type === "SELL") return dec(t.quantity).negated();
  return t.type === "BUY" || t.type === "ADJUSTMENT" ? dec(t.quantity) : ZERO;
};

/** Palygina ataskaitą su tuo, kas programoje jau įrašyta toje sąskaitoje. */
export function compareWithStored(
  statement: BrokerStatement,
  stored: readonly StoredTransaction[],
  symbolOf: ReadonlyMap<string, string>,
  importKeys: ReadonlySet<string>,
): StatementComparison {
  const held = new Map<string, Decimal>();
  for (const t of stored) {
    const symbol = t.assetId && symbolOf.get(t.assetId);
    if (symbol && t.tradeDate < statement.start) held.set(symbol, (held.get(symbol) ?? ZERO).plus(signedQuantity(t)));
  }
  const opening = statement.opening.quantities;
  const differences = [...new Set([...held.keys(), ...opening.keys()])].filter((symbol) =>
    (held.get(symbol) ?? ZERO).minus(opening.get(symbol) ?? ZERO).abs().gt("0.000001"),
  );
  const describe = (symbol: string) =>
    `${symbol}: programoje ${(held.get(symbol) ?? ZERO).toFixed()}, IBKR ${(opening.get(symbol) ?? ZERO).toFixed()}`;

  return {
    gap: differences.length
      ? `Trūksta ankstesnių operacijų. Pirmiausia importuokite IBKR ataskaitą, kuri baigiasi ${addDays(statement.start, -1)}. Kiekiai laikotarpio pradžioje nesutampa: ${differences.map(describe).join("; ")}.`
      : null,
    outdatedIds: stored
      .filter((t) => t.tradeDate >= statement.start && t.tradeDate <= statement.end && !(t.importKey && importKeys.has(t.importKey)))
      .sort((a, b) => Number(signedQuantity(b).lt(0)) - Number(signedQuantity(a).lt(0)))
      .map((t) => t.id),
  };
}

/** Valiutos, kurių likutis laikotarpio pabaigoje programoje ir ataskaitoje skiriasi. */
export function compareCash(
  statement: BrokerStatement,
  accountId: string,
  transactions: readonly FinanceTransaction[],
  manualBalances: readonly ManualCashBalance[],
): { currency: string; actual: Decimal; expected: Decimal }[] {
  const actual = new Map(
    calculateCashBalances(
      [{ id: accountId, trackCash: true }],
      transactions.filter((t) => t.accountId === accountId && t.tradeDate <= statement.end),
      manualBalances.filter((b) => b.accountId === accountId && b.asOf <= statement.end),
    ).map((b) => [b.currency, b.balance]),
  );
  const expected = statement.closing.cash;
  return [...new Set([...actual.keys(), ...expected.keys()])]
    .map((currency) => ({ currency, actual: actual.get(currency) ?? ZERO, expected: expected.get(currency) ?? ZERO }))
    .filter((c) => c.actual.minus(c.expected).abs().gt("0.05"));
}
