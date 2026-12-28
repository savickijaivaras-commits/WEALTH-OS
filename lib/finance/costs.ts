import { dec, ZERO, type Decimal } from "./decimal";
import type { FinanceTransaction } from "./types";

export interface Costs {
  /** Pirkimo, pardavimo ir kitų operacijų komisiniai. */
  commissions: Decimal;
  /** Nuo dividendų ir palūkanų išskaityti mokesčiai, atėmus grąžintus. */
  taxes: Decimal;
  /** Atskirai įrašyti mokesčiai, pvz., sąskaitos ar duomenų. */
  other: Decimal;
}

export interface YearlyCosts extends Costs {
  year: string;
}

type CostTransaction = Pick<FinanceTransaction, "type" | "tradeDate" | "assetId" | "amount" | "fee" | "tax" | "fxRate"> & {
  note: string | null;
};

/** IBKR ataskaitoje mokesčio eilutės baigiasi „- US Tax“, o palūkanų – prasideda „Withholding @ 20%“. */
const WITHHOLDING = /- [A-Z]{2} Tax\b|^Withholding @/;

/** Sumokėti mokesčiai ir komisiniai pagal metus, naujausi pirmi. Sumos – bazine valiuta, operacijos dienos kursu. */
export function calculateYearlyCosts(transactions: readonly CostTransaction[]): YearlyCosts[] {
  const years = new Map<string, YearlyCosts>();
  for (const t of transactions) {
    const fx = dec(t.fxRate);
    const amount = dec(t.amount).times(fx);
    const isWithholding = !t.assetId && WITHHOLDING.test(t.note ?? "");
    const commissions = dec(t.fee).times(fx);
    let taxes = dec(t.tax).times(fx);
    let other = ZERO;
    if (t.type === "FEE") {
      if (isWithholding) taxes = taxes.plus(amount);
      else other = amount;
    } else if (t.type === "ADJUSTMENT" && isWithholding) {
      taxes = taxes.minus(amount);
    }
    if (commissions.isZero() && taxes.isZero() && other.isZero()) continue;

    const year = t.tradeDate.slice(0, 4);
    const total = years.get(year) ?? { year, commissions: ZERO, taxes: ZERO, other: ZERO };
    years.set(year, {
      year,
      commissions: total.commissions.plus(commissions),
      taxes: total.taxes.plus(taxes),
      other: total.other.plus(other),
    });
  }
  return [...years.values()].sort((a, b) => b.year.localeCompare(a.year));
}
