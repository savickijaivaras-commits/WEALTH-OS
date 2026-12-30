import { addDays, addMonths, daysBetween } from "@/lib/dates";
import { dec, sum, ZERO, type Decimal } from "./decimal";
import { convertToBase, type Rates } from "./fx";
import { sortTransactions } from "./positions";
import type { FinanceTransaction, Position } from "./types";

type DividendTransaction = FinanceTransaction & { note: string | null };

export interface DividendPayment {
  id: string;
  date: string;
  assetId: string;
  currency: string;
  /** Išmoka už vieną akciją išmokos valiuta; null, jei jos nustatyti negalima. */
  perShare: Decimal | null;
  /** Akcijų, už kurias išmokėta, skaičius. */
  shares: Decimal | null;
  /** Sumos išmokos valiuta. */
  gross: Decimal;
  tax: Decimal;
  /** Sumos bazine valiuta išmokos dienos kursu. */
  grossBase: Decimal;
  taxBase: Decimal;
  netBase: Decimal;
}

/** Vėliau patikslintas dividendų mokestis: teigiama suma – grąžinta, neigiama – papildomai išskaityta. */
export interface TaxCorrection {
  date: string;
  symbol: string;
  amountBase: Decimal;
}

/** Pvz., „O(US7561091049) Cash Dividend USD 0.27 per Share“. */
const PER_SHARE = /Dividend ([A-Z]{3}) (\d+(?:\.\d+)?)/;
/** Pvz., „O(US7561091049) Cash Dividend USD 0.27 per Share - US Tax (už 2025-06-13)“. */
const TAX_CORRECTION = /^([A-Z0-9][A-Z0-9. ]*?)\s*\([A-Z]{2}[A-Z0-9]{9}\d\).* - [A-Z]{2} Tax\b/;
/** Tarp teisės į dividendą ir išmokos dienos praeina iki dviejų mėnesių. */
const ENTITLEMENT_DAYS = 60;

/** Akcijų kiekis po kiekvienos operacijos. */
function quantityHistory(transactions: readonly FinanceTransaction[]) {
  const history = new Map<string, { date: string; quantity: Decimal }[]>();
  for (const t of sortTransactions(transactions)) {
    if (!t.assetId || (t.type !== "BUY" && t.type !== "SELL" && t.type !== "ADJUSTMENT")) continue;
    const entries = history.get(t.assetId) ?? [];
    history.set(t.assetId, entries);
    const change = dec(t.quantity).times(t.type === "SELL" ? -1 : 1);
    entries.push({ date: t.tradeDate, quantity: (entries.at(-1)?.quantity ?? ZERO).plus(change) });
  }
  return {
    heldBefore: (assetId: string, date: string) =>
      history.get(assetId)?.findLast((e) => e.date < date)?.quantity ?? ZERO,
    largestSince: (assetId: string, from: string, to: string) =>
      (history.get(assetId) ?? [])
        .filter((e, i, all) => e.date <= to && (all[i + 1]?.date ?? to) >= from)
        .reduce((max, e) => (e.quantity.gt(max) ? e.quantity : max), ZERO),
  };
}

/** Dividendų išmokos, seniausios pirmos. */
export function listDividends(transactions: readonly DividendTransaction[]): DividendPayment[] {
  const quantities = quantityHistory(transactions);
  return sortTransactions(transactions).flatMap((t) => {
    if (t.type !== "DIVIDEND" || !t.assetId) return [];
    const note = (t as DividendTransaction).note ?? "";
    const gross = dec(t.amount);
    const tax = dec(t.tax);
    const fx = dec(t.fxRate);

    const [, currency, rate] = PER_SHARE.exec(note) ?? [];
    let perShare = currency === t.currency && dec(rate).gt(0) ? dec(rate) : null;
    // Tą pačią dieną išmokėjus ir papildomą dividendą, aprašyme lieka tik vieno dydis.
    const largest = quantities.largestSince(t.assetId, addDays(t.tradeDate, -ENTITLEMENT_DAYS), t.tradeDate);
    if (perShare && largest.gt(0) && gross.div(perShare).gt(largest.times("1.02"))) perShare = null;
    if (!perShare) {
      const held = quantities.heldBefore(t.assetId, t.tradeDate);
      if (held.gt(0)) perShare = gross.div(held);
    }

    return [{
      id: t.id,
      date: t.tradeDate,
      assetId: t.assetId,
      currency: t.currency,
      perShare,
      shares: perShare && !perShare.isZero() ? gross.div(perShare) : null,
      gross,
      tax,
      grossBase: gross.times(fx),
      taxBase: tax.times(fx),
      netBase: gross.minus(tax).minus(dec(t.fee)).times(fx),
    }];
  });
}

export function listTaxCorrections(transactions: readonly DividendTransaction[]): TaxCorrection[] {
  return transactions.flatMap((t) => {
    if (t.assetId || (t.type !== "ADJUSTMENT" && t.type !== "FEE")) return [];
    const symbol = TAX_CORRECTION.exec(t.note ?? "")?.[1];
    if (!symbol) return [];
    const amount = dec(t.amount).times(dec(t.fxRate));
    return [{ date: t.tradeDate, symbol, amountBase: t.type === "FEE" ? amount.negated() : amount }];
  });
}

/** Per visą laiką į rankas gauti dividendai pagal turtą. Dividendų nemokėjusio turto sąraše nėra. */
export function calculateReceivedDividends(
  payments: readonly DividendPayment[],
  corrections: readonly TaxCorrection[],
  assets: readonly { id: string; symbol: string }[],
): Map<string, Decimal> {
  return new Map(
    assets.flatMap(({ id, symbol }): [string, Decimal][] => {
      const own = payments.filter((p) => p.assetId === id);
      if (own.length === 0) return [];
      const corrected = corrections.filter((c) => c.symbol === symbol).map((c) => c.amountBase);
      return [[id, sum([...own.map((p) => p.netBase), ...corrected])]];
    }),
  );
}

/**
 * Visas pozicijos rezultatas: kainos pokytis, parduotos dalies pelnas ir dividendai.
 * Procentai – nuo visų pirkimų sumos, nes dividendai gauti ir už jau parduotas akcijas.
 * null – rinkos vertė nežinoma.
 */
export function calculatePositionReturn(
  position: Pick<Position, "realizedPnL" | "totalPurchased"> & { unrealizedPnL: Decimal | null },
  dividends: Decimal,
): { value: Decimal; percent: Decimal | null } | null {
  if (!position.unrealizedPnL) return null;
  const value = position.unrealizedPnL.plus(position.realizedPnL).plus(dividends);
  return {
    value,
    percent: position.totalPurchased.gt(0) ? value.div(position.totalPurchased).times(100) : null,
  };
}

export interface DividendYear {
  year: string;
  gross: Decimal;
  withheld: Decimal;
  /** Tais metais grąžintas (ar papildomai išskaitytas) ankstesnių išmokų mokestis. */
  corrected: Decimal;
  net: Decimal;
  payments: number;
  /** Priskaičiuotų dividendų pokytis, procentais. null, jei ankstesni metai nepilni. */
  growth: Decimal | null;
}

const percentChange = (from: Decimal, to: Decimal) => (from.gt(0) ? to.div(from).minus(1).times(100) : null);

/** Naujausi metai pirmi. */
export function calculateDividendYears(
  payments: readonly DividendPayment[],
  corrections: readonly TaxCorrection[],
): DividendYear[] {
  const names = [...new Set([...payments, ...corrections].map((p) => p.date.slice(0, 4)))].sort();
  const first = payments[0]?.date ?? "";
  // Pirmaisiais metais dividendai galėjo prasidėti metų viduryje, tada palyginimas klaidintų.
  const isPartial = (year: string) => first.startsWith(year) && first.slice(5) > "03-31";
  const grossOf = (year: string) => sum(payments.filter((p) => p.date.startsWith(year)).map((p) => p.grossBase));
  return names
    .map((year) => {
      const own = payments.filter((p) => p.date.startsWith(year));
      const corrected = sum(corrections.filter((c) => c.date.startsWith(year)).map((c) => c.amountBase));
      return {
        year,
        gross: grossOf(year),
        withheld: sum(own.map((p) => p.taxBase)),
        corrected,
        net: sum(own.map((p) => p.netBase)).plus(corrected),
        payments: own.length,
        growth: isPartial(String(Number(year) - 1)) ? null : percentChange(grossOf(String(Number(year) - 1)), grossOf(year)),
      };
    })
    .reverse();
}

/** 12 mėnesių laikotarpis, kuris baigiasi nurodytą dieną (imtinai). */
const lastTwelveMonths = (payments: readonly DividendPayment[], end: string) => {
  const start = addMonths(end, -12);
  return payments.filter((p) => p.date > start && p.date <= end);
};

export interface IncomeChange {
  current: Decimal;
  previous: Decimal;
  currentNet: Decimal;
  percent: Decimal | null;
  /** Akcijų kiekis, naujos ir parduotos pozicijos. */
  shares: Decimal;
  /** Pačių įmonių pakeistas dividendas už akciją. */
  rate: Decimal;
  currency: Decimal;
}

/**
 * Kodėl per 12 mėn. pasikeitė pajamos, palyginti su ankstesniais 12 mėn. Kiekvienam turtui:
 * pajamos = akcijų ir išmokų skaičius × vidutinė išmoka už akciją × vidutinis kursas.
 * Veiksniai keičiami paeiliui, todėl jų suma tiksliai lygi visam pokyčiui.
 */
export function explainIncomeChange(payments: readonly DividendPayment[], today: string): IncomeChange {
  const current = lastTwelveMonths(payments, today);
  const previous = lastTwelveMonths(payments, addMonths(today, -12));
  const result = { shares: ZERO, rate: ZERO, currency: ZERO };

  const measure = (all: readonly DividendPayment[], assetId: string) => {
    const own = all.filter((p) => p.assetId === assetId);
    const gross = sum(own.map((p) => p.gross));
    const base = sum(own.map((p) => p.grossBase));
    const known = own.every((p) => p.shares) && new Set(own.map((p) => p.currency)).size === 1;
    const units = sum(own.map((p) => p.shares ?? ZERO));
    return known && units.gt(0) && gross.gt(0)
      ? { base, units, rate: gross.div(units), fx: base.div(gross), currency: own[0]!.currency }
      : { base, units: null };
  };

  for (const assetId of new Set([...current, ...previous].map((p) => p.assetId))) {
    const from = measure(previous, assetId);
    const to = measure(current, assetId);
    if (!from.units || !to.units || from.currency !== to.currency) {
      result.shares = result.shares.plus(to.base).minus(from.base);
      continue;
    }
    result.shares = result.shares.plus(to.units.minus(from.units).times(from.rate).times(from.fx));
    result.rate = result.rate.plus(to.units.times(to.rate.minus(from.rate)).times(from.fx));
    result.currency = result.currency.plus(to.units.times(to.rate).times(to.fx.minus(from.fx)));
  }

  const total = sum(current.map((p) => p.grossBase));
  const before = sum(previous.map((p) => p.grossBase));
  return {
    ...result,
    current: total,
    previous: before,
    currentNet: sum(current.map((p) => p.netBase)),
    percent: percentChange(before, total),
  };
}

/** Išmokų skaičius per metus pagal tipinį tarpą tarp išmokų; null – per mažai duomenų. */
export function paymentsPerYear(dates: readonly string[]): 1 | 2 | 4 | 12 | null {
  const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i]!, d)).filter((d) => d > 0).sort((a, b) => a - b);
  if (gaps.length === 0) return null;
  const typical = gaps[Math.floor(gaps.length / 2)]!;
  if (typical <= 45) return 12;
  if (typical <= 135) return 4;
  return typical <= 270 ? 2 : 1;
}

export interface ExpectedPayment {
  assetId: string;
  date: string;
  grossBase: Decimal;
  netBase: Decimal;
}

export interface DividendPosition {
  assetId: string;
  currency: string;
  perYear: number | null;
  latest: DividendPayment;
  /** Išmokos už akciją, seniausios pirmos. */
  rates: { date: string; perShare: Decimal }[];
  raises: number;
  cuts: number;
  /** Dydis nuolat svyruoja (pvz., opcionų pajamų ETF), todėl augimas neskaičiuojamas, o prognozei imamas vidurkis. */
  isVariable: boolean;
  /** Naujausios išmokos už akciją pokytis per metus, procentais. */
  rateGrowth: Decimal | null;
  /** Prognozuojama metinė išmoka už akciją. 0 – išmokos nutrūko. */
  annualPerShare: Decimal;
  /** null – trūksta valiutos kurso. */
  forwardGross: Decimal | null;
  forwardNet: Decimal | null;
  yieldOnCost: Decimal | null;
  currentYield: Decimal | null;
  receivedNet: Decimal;
  expected: ExpectedPayment[];
}

interface HeldPosition extends Pick<Position, "assetId" | "quantity" | "costBasis"> {
  symbol: string;
  marketValue: Decimal | null;
}

/** Šiuo metu turimos pozicijos, už kurias gauta dividendų. Didžiausios prognozuojamos pajamos pirmos. */
export function calculateDividendPositions(input: {
  payments: readonly DividendPayment[];
  corrections: readonly TaxCorrection[];
  positions: readonly HeldPosition[];
  baseCurrency: string;
  rates: Rates;
  today: string;
}): DividendPosition[] {
  const { today } = input;
  const received = calculateReceivedDividends(
    input.payments,
    input.corrections,
    input.positions.map((p) => ({ id: p.assetId, symbol: p.symbol })),
  );
  return input.positions
    .flatMap((position): DividendPosition[] => {
      const own = input.payments.filter((p) => p.assetId === position.assetId);
      const latest = own.at(-1);
      if (!latest || !position.quantity.gt(0)) return [];

      const rates = own.flatMap((p) => (p.perShare && p.currency === latest.currency ? [{ date: p.date, perShare: p.perShare }] : []));
      const recent = rates.filter((r) => r.date > addMonths(latest.date, -12));
      const changes = (list: typeof rates, sign: 1 | -1) =>
        list.slice(1).filter((r, i) => r.perShare.cmp(list[i]!.perShare) === sign).length;
      const isVariable = changes(recent, -1) >= 2 && changes(recent, 1) >= 2;
      const perYear = paymentsPerYear(own.map((p) => p.date));

      const yearBefore = addMonths(latest.date, -12);
      const reference = rates
        .map((r) => ({ ...r, distance: Math.abs(daysBetween(yearBefore, r.date)) }))
        .filter((r) => r.distance <= 50)
        .sort((a, b) => a.distance - b.distance)[0];
      const newest = rates.at(-1)?.perShare ?? null;

      const interval = perYear ? 365 / perYear : 365;
      const isStopped = daysBetween(latest.date, today) > interval * 1.5 + 15;
      const recentSum = sum(recent.map((r) => r.perShare));
      let annualPerShare = ZERO;
      if (!isStopped && newest) {
        if (!perYear) annualPerShare = recentSum;
        else annualPerShare = (isVariable ? recentSum.div(recent.length) : newest).times(perYear);
      }

      const lastYear = lastTwelveMonths(own, latest.date);
      const kept = sum(lastYear.map((p) => p.netBase)).div(sum(lastYear.map((p) => p.grossBase)));
      const forwardGross = convertToBase(
        annualPerShare.times(position.quantity), latest.currency, input.baseCurrency, input.rates,
      );
      const forwardNet = forwardGross?.times(kept) ?? null;
      const count = perYear ?? 1;
      const ratio = (value: Decimal | null) =>
        forwardGross && value?.gt(0) ? forwardGross.div(value).times(100) : null;

      return [{
        assetId: position.assetId,
        currency: latest.currency,
        perYear,
        latest,
        rates,
        raises: changes(rates, 1),
        cuts: changes(rates, -1),
        isVariable,
        rateGrowth: !isVariable && newest && reference ? percentChange(reference.perShare, newest) : null,
        annualPerShare,
        forwardGross,
        forwardNet,
        yieldOnCost: ratio(position.costBasis),
        currentYield: ratio(position.marketValue),
        receivedNet: received.get(position.assetId) ?? ZERO,
        expected:
          forwardGross?.gt(0) && forwardNet
            ? Array.from({ length: count }, (_, i) => {
                const date = addMonths(latest.date, ((i + 1) * 12) / count);
                return {
                  assetId: position.assetId,
                  // Vėluojanti išmoka laukiama artimiausiu metu.
                  date: date < today ? today : date,
                  grossBase: forwardGross.div(count),
                  netBase: forwardNet.div(count),
                };
              })
            : [],
      }];
    })
    .sort((a, b) => (b.forwardGross ?? ZERO).cmp(a.forwardGross ?? ZERO));
}
