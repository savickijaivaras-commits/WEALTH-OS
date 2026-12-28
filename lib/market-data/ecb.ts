import Papa from "papaparse";
import { z } from "zod";
import { addDays, isIsoDate } from "@/lib/dates";
import { Decimal } from "@/lib/finance";
import { CURRENCIES } from "@/lib/labels";
import { MarketDataError, type FetchText } from "./provider";

const ENDPOINT = "https://data-api.ecb.europa.eu/service/data/EXR";
const RATE_DECIMALS = 12;

export interface ReferenceRate {
  currency: string;
  /** Kiek bazinės valiutos vienetų vertas 1 `currency` vienetas. */
  rate: string;
  date: string;
}

const rows = z
  .array(
    z.object({
      CURRENCY: z.string(),
      TIME_PERIOD: z.string().refine(isIsoDate),
      OBS_VALUE: z.string().regex(/^\d+(\.\d+)?$/),
    }),
  )
  .min(1);

/** Savaitgaliais ir per šventes ECB kursų neskelbia, todėl tinka ir iki 7 d. senesnis. */
const MAX_AGE_DAYS = 7;

/** Praėjusių dienų kursai. Raktas – „USD|2026-01-31“; nerastų kursų rezultate nėra. */
export async function getEcbHistory(
  fetchText: FetchText,
  needs: readonly { currency: string; date: string }[],
  baseCurrency: string,
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (needs.length === 0) return result;
  const codes = [...new Set([baseCurrency, ...needs.map((n) => n.currency)])].filter((c) => c !== "EUR").sort().join("+");
  const dates = needs.map((n) => n.date).sort();
  const start = addDays(dates[0]!, -MAX_AGE_DAYS);
  const end = dates.at(-1)!;
  const text = await fetchText(`${ENDPOINT}/D.${codes}.EUR.SP00.A?startPeriod=${start}&endPeriod=${end}&format=csvdata`, {
    cacheKey: `ecb|${codes}|${start}|${end}`,
    ttlSeconds: 3600,
    timeoutSeconds: 40,
  });
  const parsed = rows.safeParse(Papa.parse(text, { header: true, skipEmptyLines: true }).data);
  if (!parsed.success) throw new MarketDataError("netikėtas atsakymo formatas");

  const perEuro = new Map(parsed.data.map((r) => [`${r.CURRENCY}|${r.TIME_PERIOD}`, new Decimal(r.OBS_VALUE)]));
  const find = (currency: string, date: string) => {
    if (currency === "EUR") return new Decimal(1);
    for (let age = 0; age <= MAX_AGE_DAYS; age += 1) {
      const value = perEuro.get(`${currency}|${addDays(date, -age)}`);
      if (value) return value;
    }
    return undefined;
  };
  for (const { currency, date } of needs) {
    const from = find(currency, date);
    const base = find(baseCurrency, date);
    if (from && base && !from.isZero()) {
      result.set(`${currency}|${date}`, base.div(from).toDecimalPlaces(RATE_DECIMALS).toFixed());
    }
  }
  return result;
}

/** Naujausi ECB orientaciniai kursai. ECB skelbia, kiek valiutos vienetų vertas 1 euras. */
export async function getEcbRates(
  fetchText: FetchText,
  currencies: readonly string[],
  baseCurrency: string,
): Promise<ReferenceRate[]> {
  // Visada prašomos visos valiutos, kad atsakymas podėlyje tiktų visiems.
  const all = CURRENCIES.filter((c) => c !== "EUR").join("+");
  const text = await fetchText(`${ENDPOINT}/D.${all}.EUR.SP00.A?lastNObservations=1&format=csvdata`, {
    cacheKey: `ecb|${all}`,
    ttlSeconds: 3600,
    // ECB serveris kartais atsako tik po 10–20 sekundžių.
    timeoutSeconds: 40,
  });
  const parsed = rows.safeParse(Papa.parse(text, { header: true, skipEmptyLines: true }).data);
  if (!parsed.success) throw new MarketDataError("netikėtas atsakymo formatas");

  const perEuro = new Map(
    parsed.data.map((r) => [r.CURRENCY, { value: new Decimal(r.OBS_VALUE), date: r.TIME_PERIOD }]),
  );
  const euro = { value: new Decimal(1), date: "9999-12-31" };
  const find = (currency: string) => (currency === "EUR" ? euro : perEuro.get(currency));
  const base = find(baseCurrency);
  if (!base) return [];
  return currencies.flatMap((currency) => {
    const from = find(currency);
    if (!from || currency === baseCurrency || from.value.isZero()) return [];
    return [
      {
        currency,
        rate: base.value.div(from.value).toDecimalPlaces(RATE_DECIMALS).toFixed(),
        // Kryžminis kursas galioja tik nuo senesnės iš dviejų datų.
        date: from.date < base.date ? from.date : base.date,
      },
    ];
  });
}
