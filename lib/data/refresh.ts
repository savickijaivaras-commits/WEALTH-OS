import "server-only";
import { describeFailure } from "@/lib/market-data/collect";
import { getEcbRates } from "@/lib/market-data/ecb";
import { fetchText } from "@/lib/market-data/http";
import type { Quote, QuoteRequest } from "@/lib/market-data/provider";
import { createProviders } from "@/lib/market-data/registry";
import type { Session } from "@/lib/session";
import type { PriceRefreshResult } from "@/types/price-refresh";
import { loadPortfolio } from "./queries";
import { saveAutomatic } from "./save-automatic";

type Portfolio = Awaited<ReturnType<typeof loadPortfolio>>;

/** Tiek telpa į asset_prices.source. */
const SOURCE_LENGTH = 40;

/** Turtas, kurio dar turima arba kuris dar neturi operacijų. Parduotam turtui užklausos nenaudojamos. */
function toRequests({ assets, summary }: Portfolio): QuoteRequest[] {
  const sold = new Set(summary.positions.filter((p) => p.quantity.isZero()).map((p) => p.assetId));
  return assets
    .filter((a) => !sold.has(a.id))
    .map((a) => ({ assetId: a.id, symbol: a.symbol, isin: a.isin, type: a.type, currency: a.currency }));
}

function usedCurrencies(data: Portfolio, baseCurrency: string): string[] {
  const used = new Set(
    [data.accounts, data.assets, data.transactions, data.cashBalances, data.otherAssets, data.liabilities]
      .flat()
      .map((row) => row.currency),
  );
  used.delete(baseCurrency);
  return [...used];
}

async function refreshPrices(session: Session, requests: QuoteRequest[]): Promise<PriceRefreshResult> {
  const results = await Promise.all(
    createProviders(fetchText).map(async (provider) => {
      const own = requests.filter((r) => provider.types.includes(r.type));
      if (own.length === 0 || !provider.isConfigured()) return { quotes: [], problems: [] };
      const { quotes, error } = await provider
        .getQuotes(own)
        .catch((reason: unknown) => ({ quotes: [] as Quote[], error: describeFailure(reason) }));
      const received = new Set(quotes.map((q) => q.assetId));
      const missing = own.filter((r) => !received.has(r.assetId)).map((r) => r.symbol);
      const problems =
        missing.length === 0 ? [] : [`${provider.label}, ${missing.join(", ")}: ${error ?? "kaina nerasta, patikrinkite simbolį, ISIN ir valiutą"}.`];
      return { quotes: quotes.map((q) => ({ ...q, source: `${provider.id}:${q.reference}` })), problems };
    }),
  );
  const updated = await saveAutomatic(
    session,
    { table: "asset_prices", key: "asset_id", date: "price_date", value: "price", onConflict: "asset_id,price_date" },
    results
      .flatMap((r) => r.quotes)
      .map((q) => ({
        workspace_id: session.workspace.id,
        asset_id: q.assetId,
        price: q.price,
        currency: q.currency,
        price_date: q.date,
        source: q.source.slice(0, SOURCE_LENGTH),
      })),
  );
  return { updated, problems: results.flatMap((r) => r.problems) };
}

async function refreshRates(session: Session, currencies: string[]): Promise<PriceRefreshResult> {
  if (currencies.length === 0) return { updated: 0, problems: [] };
  const base = session.workspace.baseCurrency;
  let rates;
  try {
    rates = await getEcbRates(fetchText, currencies, base);
  } catch (reason) {
    return { updated: 0, problems: [`Valiutų kursai: ${describeFailure(reason)}.`] };
  }
  const updated = await saveAutomatic(
    session,
    {
      table: "exchange_rates",
      key: "from_currency",
      date: "rate_date",
      value: "rate",
      onConflict: "workspace_id,from_currency,to_currency,rate_date",
      scope: { to_currency: base },
    },
    rates.map((r) => ({
      workspace_id: session.workspace.id,
      from_currency: r.currency,
      to_currency: base,
      rate: r.rate,
      rate_date: r.date,
      source: "ECB",
    })),
  );
  return { updated, problems: [] };
}

/** Gauna kainas ir kursus iš tiekėjų ir įrašo juos vartotojo teisėmis. */
export async function refreshMarketData(session: Session): Promise<PriceRefreshResult> {
  const data = await loadPortfolio(session);
  const [prices, rates] = await Promise.all([
    refreshPrices(session, toRequests(data)),
    refreshRates(session, usedCurrencies(data, session.workspace.baseCurrency)),
  ]);
  return { updated: prices.updated + rates.updated, problems: [...prices.problems, ...rates.problems] };
}
