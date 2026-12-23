import { dec, type Decimal, type DecimalInput } from "./decimal";

export type Rates = ReadonlyMap<string, DecimalInput>;

/** Konvertuoja į bazinę valiutą. Jei kurso nėra, grąžina null – kursas niekada nespėjamas. */
export function convertToBase(
  amount: DecimalInput,
  currency: string,
  baseCurrency: string,
  rates: Rates,
): Decimal | null {
  if (currency === baseCurrency) return dec(amount);
  const rate = rates.get(currency);
  return rate === undefined ? null : dec(amount).times(dec(rate));
}
