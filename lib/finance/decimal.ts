import DecimalJs from "decimal.js";

/** Atskira konstruktoriaus kopija, kad globali decimal.js konfigūracija nekeistų rezultatų. */
export const Decimal = DecimalJs.clone({ precision: 60, rounding: DecimalJs.ROUND_HALF_UP });
export type Decimal = DecimalJs;
export type DecimalInput = string | DecimalJs;

export const ZERO = new Decimal(0);

export function dec(value: DecimalInput | null | undefined): Decimal {
  return value == null ? ZERO : new Decimal(value);
}

export function sum(values: Iterable<Decimal>): Decimal {
  let total: Decimal = ZERO;
  for (const value of values) total = total.plus(value);
  return total;
}

/**
 * Vartotojo įvestą skaičių paverčia kanonine dešimtaine eilute.
 * Priima „1 234,56", „1234.56", „1,234.56" ir „1.234,56"; kitaip grąžina null.
 * Vienintelis skirtukas visada laikomas dešimtainiu (lietuviška rašyba).
 */
export function parseDecimalInput(raw: string): string | null {
  let text = raw.replace(/[\s\u00a0\u202f']/g, "").replace(/^\u2212/, "-");
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const [group, decimal] = lastComma > lastDot ? [".", ","] : [",", "."];
    const [integer = "", ...fraction] = text.split(decimal);
    const groups = integer.replace(/^[+-]/, "").split(group);
    const validGroups =
      fraction.length === 1 &&
      !fraction[0]!.includes(group) &&
      /^\d{1,3}$/.test(groups[0]!) &&
      groups.slice(1).every((part) => /^\d{3}$/.test(part));
    if (!validGroups) return null;
    text = `${integer.replaceAll(group, "")}.${fraction[0]}`;
  } else {
    text = text.replace(",", ".");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  return new Decimal(text).toFixed();
}
