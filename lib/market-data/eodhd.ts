import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { Decimal } from "@/lib/finance";
import { CURRENCIES } from "@/lib/labels";
import { collect } from "./collect";
import { MarketDataError, type FetchText, type MarketDataProvider, type Quote, type QuoteRequest } from "./provider";

const ENDPOINT = "https://eodhd.com/api/search";
/** Kaina skelbiama kartą per dieną, o nemokamame plane yra 20 užklausų per dieną. */
const DAY = 86_400;
/** Kai tas pats popierius ta pačia valiuta prekiaujamas keliose biržose, imama likvidesnė. */
const EXCHANGES = ["XETRA", "AS", "PA", "MI", "LSE", "US"];

/** EODHD skyriai, kuriuose ne vertybiniai popieriai: kriptovaliutos, valiutos, indeksai. */
const NOT_SECURITIES = ["CC", "FOREX", "INDX"];

const listings = z.array(
  z.object({
    Code: z.string(),
    Exchange: z.string(),
    Name: z.string(),
    Currency: z.string().nullable(),
    ISIN: z.string().nullish(),
    previousClose: z.number().nullish(),
    previousCloseDate: z.string().nullish(),
  }),
);
type Listing = z.output<typeof listings>[number];

/** Londono birža kainas skelbia pensais (GBX), o programoje jos laikomos svarais. */
function inPounds(listing: Listing): Listing {
  if (listing.Currency !== "GBX" || listing.previousClose == null) return listing;
  return { ...listing, Currency: "GBP", previousClose: new Decimal(listing.previousClose).div(100).toNumber() };
}

const rank = (l: Listing) => {
  const index = EXCHANGES.indexOf(l.Exchange);
  return index < 0 ? EXCHANGES.length : index;
};

/** EODHD prie JAV biržos popierių ISIN nepateikia, todėl jie ieškomi pagal simbolį. */
const isUsListed = (r: QuoteRequest) => r.currency === "USD" && Boolean(r.isin?.startsWith("US"));

function isSameSecurity(request: QuoteRequest, l: Listing): boolean {
  const sameSymbol = l.Code.toUpperCase() === request.symbol.toUpperCase();
  if (!request.isin) return sameSymbol;
  // JAV biržoje simbolis priklauso vienai įmonei. Kitas ISIN reikštų kitą popierių.
  return l.ISIN === request.isin || (isUsListed(request) && l.Exchange === "US" && !l.ISIN && sameSymbol);
}

function pick(request: QuoteRequest, all: readonly Listing[]): Listing | undefined {
  const matches = all
    .map(inPounds)
    .filter((l) => l.Currency === request.currency)
    .filter((l) => isSameSecurity(request, l));
  // Be ISIN tas pats simbolis skirtingose biržose gali reikšti skirtingas įmones. Tada nespėjama.
  if (!request.isin && matches.length > 1 && (!matches[0]!.ISIN || new Set(matches.map((l) => l.ISIN)).size > 1)) {
    return undefined;
  }
  return matches
    .filter((l) => l.previousClose != null && l.previousClose > 0 && isIsoDate(l.previousCloseDate ?? ""))
    .sort((a, b) => rank(a) - rank(b))[0];
}

/** Akcijų ir ETF dienos uždarymo kainos. Viena užklausa vienam turtui. */
export const createEodhd = (fetchText: FetchText, apiKey = () => process.env.EODHD_API_KEY): MarketDataProvider => {
  async function search(query: string): Promise<Listing[]> {
    const params = new URLSearchParams({ fmt: "json", limit: "50" });
    const cacheKey = `eodhd|${query}|${params}`;
    params.set("api_token", apiKey() ?? "");
    let text: string;
    try {
      text = await fetchText(`${ENDPOINT}/${encodeURIComponent(query)}?${params}`, {
        cacheKey,
        ttlSeconds: DAY,
        timeoutSeconds: 15,
      });
    } catch (error) {
      if (error instanceof MarketDataError && error.status === 404) return [];
      throw error;
    }
    const parsed = listings.safeParse(JSON.parse(text));
    if (!parsed.success) throw new MarketDataError("netikėtas atsakymo formatas");
    return parsed.data;
  }

  return {
    id: "EODHD",
    label: "EODHD",
    types: ["STOCK", "ETF"],
    isConfigured: () => Boolean(apiKey()),
    async findAssets(symbol) {
      const matches = (await search(symbol))
        .map(inPounds)
        .filter((l) => l.Code.toUpperCase() === symbol.toUpperCase() && !NOT_SECURITIES.includes(l.Exchange))
        .filter((l) => (CURRENCIES as readonly (string | null)[]).includes(l.Currency))
        .sort((a, b) => rank(a) - rank(b));
      // To paties popieriaus ta pačia valiuta užtenka vieno įrašo, nors jis prekiaujamas keliose biržose.
      const unique = new Map<string, Listing>();
      for (const l of matches) {
        const key = `${l.ISIN || l.Name}|${l.Currency}`;
        if (!unique.has(key)) unique.set(key, l);
      }
      return [...unique.values()].map((l) => ({
        name: l.Name.trim(),
        isin: l.ISIN || null,
        currency: l.Currency,
        venue: l.Exchange,
      }));
    },
    async getQuotes(requests) {
      const jobs = requests.map(async (r): Promise<Quote[]> => {
        const listing = pick(r, await search(r.isin && !isUsListed(r) ? r.isin : r.symbol));
        if (!listing) return [];
        return [
          {
            assetId: r.assetId,
            price: new Decimal(listing.previousClose!).toDecimalPlaces(8).toFixed(),
            currency: r.currency,
            date: listing.previousCloseDate!,
            reference: `${listing.Code}.${listing.Exchange}`,
          },
        ];
      });
      return collect(await Promise.allSettled(jobs));
    },
  };
};
