import Papa from "papaparse";
import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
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
