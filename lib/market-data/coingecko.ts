import { z } from "zod";
import { addDays, todayIso } from "@/lib/dates";
import { Decimal } from "@/lib/finance";
import { collect } from "./collect";
import { MarketDataError, type FetchText, type MarketDataProvider, type Quote, type QuoteRequest } from "./provider";

const API = "https://api.coingecko.com/api/v3/coins";
/** Be mokamo plano praeities kainos teikiamos tik už paskutinius metus. */
const HISTORY_DAYS = 365;
const DAY_SECONDS = 86_400;
const PRICE_DECIMALS = 8;

const coins = z.array(
  z.object({
    id: z.string(),
    symbol: z.string(),
    name: z.string(),
    current_price: z.number().positive().nullable(),
    last_updated: z.iso.datetime().nullable(),
  }),
);

const chart = z.object({ prices: z.array(z.tuple([z.number(), z.number().positive().nullable()])) });

/** null – kaina per maža saugomam tikslumui. */
function toPrice(value: number): string | null {
  const price = new Decimal(value).toDecimalPlaces(PRICE_DECIMALS);
  return price.isZero() ? null : price.toFixed();
}

/** Kriptovaliutų kainos. Veikia ir be rakto; nemokamas Demo raktas suteikia atskirą užklausų limitą. */
export const createCoinGecko = (
  fetchText: FetchText,
  apiKey = () => process.env.COINGECKO_API_KEY,
): MarketDataProvider => {
  const headers = () => {
    const key = apiKey();
    return key ? { "x-cg-demo-api-key": key } : undefined;
  };

  async function load(lookup: "ids" | "symbols", values: string[], currency: string) {
    const list = [...new Set(values)].sort().join(",");
    const params = new URLSearchParams({ vs_currency: currency.toLowerCase(), [lookup]: list, precision: "full" });
    // Tą patį simbolį turi daug monetų; „top“ grąžina didžiausią pagal rinkos vertę.
    if (lookup === "symbols") params.set("include_tokens", "top");
    const text = await fetchText(`${API}/markets?${params}`, {
      cacheKey: `coingecko|${params}`,
      ttlSeconds: 300,
      timeoutSeconds: 10,
      headers: headers(),
    });
    const parsed = coins.safeParse(JSON.parse(text));
    if (!parsed.success) throw new MarketDataError("netikėtas atsakymo formatas");
    return parsed.data;
  }

  async function quote(requests: readonly QuoteRequest[], lookup: "ids" | "symbols", currency: string) {
    // Bitcoin tipo turtas visada yra bitcoin, kad ir kaip vartotojas pavadino simbolį.
    const keyOf = (r: QuoteRequest) => (lookup === "ids" ? "bitcoin" : r.symbol.toLowerCase());
    const found = await load(lookup, requests.map(keyOf), currency);
    return requests.flatMap((r): Quote[] => {
      const coin = found.find((c) => (lookup === "ids" ? c.id : c.symbol.toLowerCase()) === keyOf(r));
      if (!coin?.current_price || !coin.last_updated) return [];
      const price = toPrice(coin.current_price);
      if (!price) return [];
      return [
        {
          assetId: r.assetId,
          price,
          currency,
          date: todayIso(new Date(coin.last_updated)),
          reference: coin.id,
        },
      ];
    });
  }

  return {
    id: "COINGECKO",
    label: "CoinGecko",
    types: ["BITCOIN", "CRYPTO"],
    isConfigured: () => true,
    async findAssets(symbol) {
      const found = await load("symbols", [symbol.toLowerCase()], "EUR");
      return found
        .filter((c) => c.symbol.toLowerCase() === symbol.toLowerCase())
        .map((c) => ({ name: c.name, isin: null, currency: null, venue: "CoinGecko" }));
    },
    historyDays: HISTORY_DAYS,
    async getHistory(reference, currency, dates) {
      const params = new URLSearchParams({
        vs_currency: currency.toLowerCase(), days: String(HISTORY_DAYS), interval: "daily", precision: "full",
      });
      const path = `${encodeURIComponent(reference)}/market_chart?${params}`;
      const text = await fetchText(`${API}/${path}`, {
        cacheKey: `coingecko|${path}`,
        ttlSeconds: DAY_SECONDS,
        timeoutSeconds: 10,
        headers: headers(),
      });
      const parsed = chart.safeParse(JSON.parse(text));
      if (!parsed.success) throw new MarketDataError("netikėtas atsakymo formatas");
      // Dienos taškas yra jos pradžia (00:00 UTC), todėl dienos pabaiga – kitos dienos taškas.
      const byTime = new Map(parsed.data.prices);
      return dates.flatMap((date) => {
        const value = byTime.get(Date.parse(`${addDays(date, 1)}T00:00:00Z`));
        const price = value ? toPrice(value) : null;
        return price ? [{ date, price }] : [];
      });
    },
    async getQuotes(requests) {
      const jobs = [...new Set(requests.map((r) => r.currency))].flatMap((currency) => {
        const own = requests.filter((r) => r.currency === currency);
        const bitcoin = own.filter((r) => r.type === "BITCOIN");
        const other = own.filter((r) => r.type !== "BITCOIN");
        return [
          ...(bitcoin.length > 0 ? [quote(bitcoin, "ids", currency)] : []),
          ...(other.length > 0 ? [quote(other, "symbols", currency)] : []),
        ];
      });
      return collect(await Promise.allSettled(jobs));
    },
  };
};
