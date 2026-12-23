/** Formatavimas ekranui. Skaičiavimuose Number nenaudojamas. */
type Value = string | number;

export function formatMoney(value: Value, currency: string, options: { sign?: boolean; digits?: number } = {}) {
  const digits = options.digits ?? 2;
  return new Intl.NumberFormat("lt-LT", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: options.sign ? "exceptZero" : "negative",
  }).format(Number(value));
}

/** Vieneto kaina: pigiam turtui rodoma daugiau skaitmenų. */
export const formatPrice = (value: Value, currency: string) =>
  new Intl.NumberFormat("lt-LT", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.abs(Number(value)) < 10 ? 6 : 2,
  }).format(Number(value));

export const formatQuantity = (value: Value) =>
  new Intl.NumberFormat("lt-LT", { maximumFractionDigits: 8 }).format(Number(value));

export const formatPercent = (value: Value, options: { sign?: boolean } = {}) =>
  `${new Intl.NumberFormat("lt-LT", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: options.sign ? "exceptZero" : "negative",
  }).format(Number(value))} %`;

/** Ašies žymos: sveiki skaičiai, nuo milijono – sutrumpintai. */
export const formatAxis = (value: number) =>
  new Intl.NumberFormat(
    "lt-LT",
    Math.abs(value) >= 1_000_000 ? { notation: "compact", maximumFractionDigits: 2 } : { maximumFractionDigits: 0 },
  ).format(value);
