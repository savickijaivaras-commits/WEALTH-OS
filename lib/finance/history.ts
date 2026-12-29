import { addDays, addMonths, daysBetween } from "@/lib/dates";
import { dec, Decimal, type DecimalInput } from "./decimal";
import { buildPortfolioSummary, type PortfolioInput, type PortfolioSummary } from "./summary";
import type { FinanceTransaction, QuotedPrice } from "./types";

export interface KnownValue {
  date: string;
  value: DecimalInput;
}

/**
 * Vertė pasirinktą dieną: tarp dviejų žinomų reikšmių kinta tolygiai, už kraštų lieka artimiausia.
 * Reikšmės turi būti surikiuotos pagal datą.
 */
export function valueOn(known: readonly KnownValue[], date: string): Decimal | null {
  const before = known.findLast((k) => k.date <= date);
  const next = known.find((k) => k.date > date);
  if (!before || !next) {
    const nearest = before ?? next;
    return nearest ? dec(nearest.value) : null;
  }
  const share = new Decimal(daysBetween(before.date, date)).div(daysBetween(before.date, next.date));
  return dec(before.value).plus(dec(next.value).minus(dec(before.value)).times(share));
}

/** Mėnesių pabaigos nuo nurodytos dienos iki end (neįskaitant). */
export function monthEnds(start: string, end: string): string[] {
  const dates: string[] = [];
  for (let month = `${start.slice(0, 7)}-01`; ; month = addMonths(month, 1)) {
    const last = addDays(addMonths(month, 1), -1);
    if (last >= end) return dates;
    dates.push(last);
  }
}

/**
 * Akcijų padalijimas keičia kiekį be sumos, todėl kainos prieš jį ir po jo nepalyginamos.
 * Kriptovaliutos ir pensijų fondai nedalijami: ten toks įrašas yra atlygis ar korekcija, o kaina nesikeičia.
 */
const isSplit = (t: FinanceTransaction, splittable: ReadonlySet<string>) =>
  t.type === "ADJUSTMENT" && t.assetId !== null && splittable.has(t.assetId) && dec(t.amount).isZero() && !dec(t.quantity).isZero();

/**
 * Įrašytos dienos, kurių vertė pasenusi: vėliau įvesta ar pakeista operacija, įvykusi tą dieną arba anksčiau.
 */
export function outdatedDays(
  recorded: readonly { date: string; savedAt: string }[],
  transactions: readonly { tradeDate: string; savedAt: string }[],
): string[] {
  return recorded
    .filter((r) => transactions.some((t) => t.tradeDate <= r.date && Date.parse(t.savedAt) > Date.parse(r.savedAt)))
    .map((r) => r.date);
}

/**
 * Kursai, tinkami istorijai. Importuojant įrašyti kursai (TRANSACTION) gali būti likę iš senų failų ir apytiksliai,
 * todėl iš jų imami tik ataskaitos pabaigos kursai. Sandorių kursai imami iš pačių operacijų.
 */
export function trustedRates<T extends { date: string; source: string }>(
  rates: readonly T[],
  prices: readonly { date: string; source: string }[],
): T[] {
  const statementEnds = new Set(prices.filter((p) => p.source === "IBKR").map((p) => p.date));
  return rates.filter((r) => r.source !== "TRANSACTION" || statementEnds.has(r.date));
}

type HistoryInput = Omit<PortfolioInput, "quotes" | "rates" | "cashBalances"> & {
  cashBalances: PortfolioInput["cashBalances"];
  /** Įrašytos kainos, pvz., iš brokerio ataskaitų. */
  prices: readonly { assetId: string; price: DecimalInput; currency: string; date: string }[];
  /** Įrašyti kursai į bazinę valiutą. */
  rateHistory: readonly { currency: string; rate: DecimalInput; date: string }[];
  /** Pirma diena, kurios atkurti nebereikia. */
  end: string;
  /** Papildomos dienos, kurias reikia perskaičiuoti, nors jos vėlesnės už end. */
  days?: readonly string[];
};

/**
 * Atkuria turto vertę mėnesių pabaigose iš operacijų. Kiekiai ir pinigai tikslūs, o kainos ir kursai
 * tarp žinomų dienų (sandorių, ataskaitų) įvertinami. Mėnesiai, kurių įvertinti negalima, praleidžiami.
 */
export function rebuildHistory(input: HistoryInput): { date: string; summary: PortfolioSummary }[] {
  const { transactions, end } = input;
  const byDate = <T extends { date: string }>(rows: T[]) => rows.sort((a, b) => a.date.localeCompare(b.date));
  const first = transactions.reduce<string | null>((min, t) => (min === null || t.tradeDate < min ? t.tradeDate : min), null);
  if (!first) return [];

  const quotes = new Map<string, { date: string; value: DecimalInput; currency: string }[]>();
  const addQuote = (assetId: string, quote: { date: string; value: DecimalInput; currency: string }) => {
    const list = quotes.get(assetId);
    if (list) list.push(quote);
    else quotes.set(assetId, [quote]);
  };
  const splits = new Map<string, string[]>();
  const splittable = new Set(input.assets.filter((a) => a.type === "STOCK" || a.type === "ETF").map((a) => a.id));
  const rates = new Map<string, Map<string, DecimalInput>>();
  const addRate = (currency: string, date: string, rate: DecimalInput) => {
    const known = rates.get(currency) ?? new Map<string, DecimalInput>();
    rates.set(currency, known.set(date, rate));
  };

  for (const t of transactions) {
    if (t.currency !== input.baseCurrency) addRate(t.currency, t.tradeDate, t.fxRate);
    if (!t.assetId) continue;
    if ((t.type === "BUY" || t.type === "SELL") && t.price !== null) {
      addQuote(t.assetId, { date: t.tradeDate, value: t.price, currency: t.currency });
    } else if (isSplit(t, splittable)) {
      splits.set(t.assetId, [...(splits.get(t.assetId) ?? []), t.tradeDate]);
    }
  }
  for (const p of input.prices) addQuote(p.assetId, { date: p.date, value: p.price, currency: p.currency });
  for (const r of input.rateHistory) addRate(r.currency, r.date, r.rate);
  for (const list of quotes.values()) byDate(list);
  const rateLists = [...rates].map(([currency, known]) => [currency, byDate([...known].map(([date, value]) => ({ date, value })))] as const);

  return [...monthEnds(first, end), ...(input.days ?? [])].flatMap((date) => {
    const pricesNow = new Map<string, QuotedPrice>();
    for (const [assetId, list] of quotes) {
      const dates = splits.get(assetId) ?? [];
      const from = dates.findLast((d) => d <= date) ?? "";
      const to = dates.find((d) => d > date) ?? "9999";
      const currency = list.at(-1)!.currency;
      const price = valueOn(list.filter((q) => q.date >= from && q.date < to && q.currency === currency), date);
      if (price) pricesNow.set(assetId, { price, currency, date, source: "ESTIMATE" });
    }
    const ratesNow = new Map(rateLists.map(([currency, known]) => [currency, valueOn(known, date)!]));
    const summary = buildPortfolioSummary({
      baseCurrency: input.baseCurrency,
      accounts: input.accounts,
      assets: input.assets,
      transactions: transactions.filter((t) => t.tradeDate <= date),
      quotes: pricesNow,
      rates: ratesNow,
      cashBalances: input.cashBalances.filter((c) => c.asOf <= date),
      otherAssets: input.otherAssets,
      liabilities: input.liabilities,
    });
    return summary.isComplete ? [{ date, summary }] : [];
  });
}
