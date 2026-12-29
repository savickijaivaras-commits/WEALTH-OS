import "server-only";
import { addDays, todayIso } from "@/lib/dates";
import { monthEnds } from "@/lib/finance";
import { describeFailure } from "@/lib/market-data/collect";
import { getEcbRates } from "@/lib/market-data/ecb";
import { fetchText } from "@/lib/market-data/http";
import type { MarketDataProvider, Quote, QuoteRequest } from "@/lib/market-data/provider";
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

const PRICE_TARGET = {
  table: "asset_prices", key: "asset_id", date: "price_date", value: "price", onConflict: "asset_id,price_date",
} as const;

/**
 * Augimo grafikui: trūkstamos mėnesių pabaigos kainos nuo pirmos turto operacijos.
 * Įrašytos kainos antrą kartą neprašomos, todėl užklausa turtui paprastai siunčiama kartą per mėnesį.
 */
async function backfillHistory(
  session: Session,
  provider: MarketDataProvider,
  quotes: readonly Quote[],
  firstTrades: ReadonlyMap<string, string>,
): Promise<PriceRefreshResult> {
  if (!provider.getHistory || !provider.historyDays) return { updated: 0, problems: [] };
  const today = todayIso();
  const earliest = addDays(today, 1 - provider.historyDays);
  // Šiandienos ir vakar dienos pabaigos tiekėjas dar gali neturėti.
  const wanted = quotes.flatMap((quote) => {
    const first = firstTrades.get(quote.assetId);
    if (!first) return [];
    const dates = monthEnds(first > earliest ? first : earliest, addDays(today, -1));
    return dates.length > 0 ? [{ quote, dates }] : [];
  });
  if (wanted.length === 0) return { updated: 0, problems: [] };

  const { data, error } = await session.supabase
    .from("asset_prices")
    .select("asset_id, price_date")
    .eq("workspace_id", session.workspace.id)
    .in("asset_id", wanted.map((w) => w.quote.assetId))
    .in("price_date", [...new Set(wanted.flatMap((w) => w.dates))]);
  if (error) throw new Error(`Nepavyko perskaityti kainų istorijos: ${error.message}`);
  const stored = new Set(data.map((row) => `${row.asset_id}|${row.price_date}`));

  const rows: Record<string, string>[] = [];
  let failure: string | null = null;
  // Po vieną: nemokamas planas riboja užklausų dažnį.
  for (const { quote, dates } of wanted) {
    const missing = dates.filter((date) => !stored.has(`${quote.assetId}|${date}`));
    if (missing.length === 0) continue;
    try {
      const history = await provider.getHistory(quote.reference, quote.currency, missing);
      rows.push(
        ...history.map(({ date, price }) => ({
          workspace_id: session.workspace.id,
          asset_id: quote.assetId,
          price,
          currency: quote.currency,
          price_date: date,
          source: `${provider.id}:${quote.reference}`.slice(0, SOURCE_LENGTH),
        })),
      );
    } catch (reason) {
      failure = describeFailure(reason);
      break;
    }
  }
  return {
    updated: await saveAutomatic(session, PRICE_TARGET, rows),
    problems: failure ? [`${provider.label}, praėjusių mėnesių kainos: ${failure}.`] : [],
  };
}

async function refreshPrices(
  session: Session,
  requests: QuoteRequest[],
  firstTrades: ReadonlyMap<string, string>,
): Promise<PriceRefreshResult> {
  const results = await Promise.all(
    createProviders(fetchText).map(async (provider) => {
      const own = requests.filter((r) => provider.types.includes(r.type));
      if (own.length === 0 || !provider.isConfigured()) return { provider, quotes: [], problems: [] };
      const { quotes, error } = await provider
        .getQuotes(own)
        .catch((reason: unknown) => ({ quotes: [] as Quote[], error: describeFailure(reason) }));
      const received = new Set(quotes.map((q) => q.assetId));
      const missing = own.filter((r) => !received.has(r.assetId)).map((r) => r.symbol);
      const problems =
        missing.length === 0 ? [] : [`${provider.label}, ${missing.join(", ")}: ${error ?? "kaina nerasta, patikrinkite simbolį, ISIN ir valiutą"}.`];
      return { provider, quotes: quotes.map((q) => ({ ...q, source: `${provider.id}:${q.reference}` })), problems };
    }),
  );
  const updated = await saveAutomatic(
    session,
    PRICE_TARGET,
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
  const history = await Promise.all(results.map((r) => backfillHistory(session, r.provider, r.quotes, firstTrades)));
  const all = [...results, ...history];
  return { updated: history.reduce((total, h) => total + h.updated, updated), problems: all.flatMap((r) => r.problems) };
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
  const firstTrades = new Map<string, string>();
  for (const t of data.transactions) {
    const known = t.asset_id && firstTrades.get(t.asset_id);
    if (t.asset_id && (!known || t.trade_date < known)) firstTrades.set(t.asset_id, t.trade_date);
  }
  const [prices, rates] = await Promise.all([
    refreshPrices(session, toRequests(data), firstTrades),
    refreshRates(session, usedCurrencies(data, session.workspace.baseCurrency)),
  ]);
  return { updated: prices.updated + rates.updated, problems: [...prices.problems, ...rates.problems] };
}
