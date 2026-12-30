import { calculateCashBalances, type CashAccount, type ManualCashBalance } from "./cash";
import { type Decimal, dec, sum, ZERO } from "./decimal";
import { convertToBase, type Rates } from "./fx";
import type { FinanceTransaction } from "./types";

/**
 * Sutelktinio financavimo platforma vedama kaip sąskaita: įmokos − išėmimai + palūkanos − mokesčiai = jos vertė.
 * Palūkanos – pinigų korekcija, kurios pastaba prasideda žodžiu „Palūkanos“.
 */
const NOTE = /^Palūkanos\b:?\s*/;
const PROJECT_CODE = /^P\d{8}(?:-\d+)?(?=\s|$)/;

export const interestNote = (code: string, name: string) => `Palūkanos: ${code} ${name}`.trim();

export const isInterest = (t: Pick<FinanceTransaction, "type" | "assetId" | "note">) =>
  t.type === "ADJUSTMENT" && !t.assetId && NOTE.test(t.note ?? "");

export interface LoanInterest {
  id: string;
  accountId: string;
  date: string;
  /** Profitus projekto numeris. */
  code: string | null;
  /** Tuščias, kai projektas nenurodytas. */
  name: string;
  /** Bazine valiuta išmokėjimo dienos kursu. */
  amount: Decimal;
}

/** Platformose gautos palūkanos, naujausios pirmos. */
export function listLoanInterest(
  transactions: readonly FinanceTransaction[],
  platformIds: ReadonlySet<string>,
): LoanInterest[] {
  return transactions
    .filter((t) => platformIds.has(t.accountId) && isInterest(t))
    .map((t) => {
      const text = t.note!.replace(NOTE, "").trim();
      const code = PROJECT_CODE.exec(text)?.[0] ?? null;
      return {
        id: t.id,
        accountId: t.accountId,
        date: t.tradeDate,
        code,
        name: code ? text.slice(code.length).trim() : text,
        amount: dec(t.amount).times(dec(t.fxRate)),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Palūkanos pagal projektą, daugiausia uždirbę pirmi. */
export function interestByProject(interest: readonly LoanInterest[]) {
  const projects = new Map<string, { key: string; code: string | null; name: string; amount: Decimal; payments: number; lastPaid: string }>();
  for (const i of interest) {
    const key = i.code ?? i.name;
    const p = projects.get(key);
    projects.set(key, {
      key,
      code: i.code,
      name: p?.name ?? i.name,
      amount: (p?.amount ?? ZERO).plus(i.amount),
      payments: (p?.payments ?? 0) + 1,
      lastPaid: p && p.lastPaid > i.date ? p.lastPaid : i.date,
    });
  }
  return [...projects.values()].sort((a, b) => b.amount.comparedTo(a.amount));
}

export function interestByYear(interest: readonly LoanInterest[]): { year: string; amount: Decimal }[] {
  const years = new Map<string, Decimal>();
  for (const i of interest) {
    const year = i.date.slice(0, 4);
    years.set(year, (years.get(year) ?? ZERO).plus(i.amount));
  }
  return [...years].map(([year, amount]) => ({ year, amount })).sort((a, b) => b.year.localeCompare(a.year));
}

/** Įmokos − išėmimai nurodytose platformose, bazine valiuta. */
export const loansInvested = (transactions: readonly FinanceTransaction[], platformIds: ReadonlySet<string>): Decimal =>
  sum(
    transactions
      .filter((t) => platformIds.has(t.accountId) && (t.type === "DEPOSIT" || t.type === "WITHDRAWAL"))
      .map((t) => dec(t.amount).times(dec(t.fxRate)).times(t.type === "DEPOSIT" ? 1 : -1)),
  );

/** Platformų vertė ir investuota suma dienos pabaigoje. value null – trūksta valiutos kurso. */
export function loansOn(
  input: {
    baseCurrency: string;
    platforms: readonly CashAccount[];
    transactions: readonly FinanceTransaction[];
    cashBalances: readonly ManualCashBalance[];
    rates: Rates;
  },
  date: string,
): { value: Decimal | null; invested: Decimal } {
  const ids = new Set(input.platforms.map((a) => a.id));
  const transactions = input.transactions.filter((t) => ids.has(t.accountId) && t.tradeDate <= date);
  const values = calculateCashBalances(
    input.platforms,
    transactions,
    input.cashBalances.filter((b) => ids.has(b.accountId) && b.asOf <= date),
  ).map((b) => convertToBase(b.balance, b.currency, input.baseCurrency, input.rates));
  return {
    value: values.every((v) => v !== null) ? sum(values) : null,
    invested: loansInvested(transactions, ids),
  };
}
