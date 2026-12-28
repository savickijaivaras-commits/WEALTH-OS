import { z } from "zod";
import { todayIso } from "@/lib/dates";
import { Decimal } from "@/lib/finance";
import { collect } from "./collect";
import { MarketDataError, type FetchText, type MarketDataProvider, type Quote, type QuoteRequest } from "./provider";

const ENDPOINT = "https://api.coingecko.com/api/v3/coins/markets";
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

/** Kriptovaliutų kainos. Veikia ir be rakto; nemokamas Demo raktas suteikia atskirą užklausų limitą. */
export const createCoinGecko = (
  fetchText: FetchText,
  apiKey = () => process.env.COINGECKO_API_KEY,
): MarketDataProvider => {
  async function load(lookup: "ids" | "symbols", values: string[], currency: string) {
    const list = [...new Set(values)].sort().join(",");
    const params = new URLSearchParams({ vs_currency: currency.toLowerCase(), [lookup]: list, precision: "full" });
    // Tą patį simbolį turi daug monetų; „top“ grąžina didžiausią pagal rinkos vertę.
    if (lookup === "symbols") params.set("include_tokens", "top");
    const key = apiKey();
    const text = await fetchText(`${ENDPOINT}?${params}`, {
      cacheKey: `coingecko|${params}`,
      ttlSeconds: 300,
      timeoutSeconds: 10,
      headers: key ? { "x-cg-demo-api-key": key } : undefined,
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
      const price = new Decimal(coin.current_price).toDecimalPlaces(PRICE_DECIMALS);
      if (price.isZero()) return [];
      return [
        {
          assetId: r.assetId,
          price: price.toFixed(),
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
