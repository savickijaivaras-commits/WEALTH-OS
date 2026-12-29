import { afterEach, describe, expect, it, vi } from "vitest";
import { priceSourceLabel } from "@/lib/labels";
import { createCoinGecko } from "@/lib/market-data/coingecko";
import { getEcbRates } from "@/lib/market-data/ecb";
import { createEodhd } from "@/lib/market-data/eodhd";
import { MarketDataError, type FetchOptions, type QuoteRequest } from "@/lib/market-data/provider";
import { getMarketDataStatus } from "@/lib/market-data/registry";

const request = (fields: Partial<QuoteRequest>): QuoteRequest => ({
  assetId: "a", symbol: "X", isin: null, type: "ETF", currency: "EUR", ...fields,
});
const respond = (body: unknown) =>
  vi.fn<(url: string, options: FetchOptions) => Promise<string>>(async () => (typeof body === "string" ? body : JSON.stringify(body)));

describe("CoinGecko", () => {
  const coin = (id: string, symbol: string, price: number | null) => ({
    id, symbol, name: id, current_price: price, last_updated: "2026-12-28T22:46:48.000Z",
  });

  it("Bitcoin randa pagal id, kitas monetas pagal simbolį, datą ima Vilniaus laiku", async () => {
    const fetchText = respond([coin("bitcoin", "btc", 45258.281563708384), coin("ethereum", "eth", 1437.16)]);
    const { quotes, error } = await createCoinGecko(fetchText, () => undefined).getQuotes([
      request({ assetId: "b", symbol: "XBT", type: "BITCOIN" }),
      request({ assetId: "e", symbol: "ETH", type: "CRYPTO" }),
    ]);
    expect(error).toBeUndefined();
    expect(quotes).toEqual([
      { assetId: "b", price: "45258.28156371", currency: "EUR", date: "2026-12-29", reference: "bitcoin" },
      { assetId: "e", price: "1437.16", currency: "EUR", date: "2026-12-29", reference: "ethereum" },
    ]);
    expect(fetchText.mock.calls[0]![0]).toContain("ids=bitcoin");
    expect(fetchText.mock.calls[1]![0]).toContain("symbols=eth");
  });
  it("nerastos ar neįkainotos monetos neužpildo", async () => {
    const provider = createCoinGecko(respond([coin("abc", "abc", null)]), () => undefined);
    const result = await provider.getQuotes([request({ symbol: "ABC", type: "CRYPTO" }), request({ symbol: "NERA", type: "CRYPTO" })]);
    expect(result).toEqual({ quotes: [], error: undefined });
  });
  it("pagal simbolį randa monetos pavadinimą", async () => {
    expect(await createCoinGecko(respond([coin("ethereum", "eth", 1)]), () => undefined).findAssets("ETH")).toEqual([
      { name: "ethereum", isin: null, currency: null, venue: "CoinGecko" },
    ]);
  });
  it("vienos valiutos klaida nepaslepia kitos valiutos kainų", async () => {
    const fetchText = vi.fn(async (url: string) => {
      if (url.includes("vs_currency=usd")) throw new MarketDataError("limitas", 429);
      return JSON.stringify([coin("bitcoin", "btc", 1)]);
    });
    const result = await createCoinGecko(fetchText, () => undefined).getQuotes([
      request({ type: "BITCOIN" }), request({ type: "BITCOIN", currency: "USD" }),
    ]);
    expect(result.quotes).toHaveLength(1);
    expect(result.error).toBe("limitas");
  });
  it("istorijoje dienos pabaigos kaina yra kitos dienos pradžios taškas, o trūkstamos dienos praleidžiamos", async () => {
    const at = (iso: string, price: number | null) => [Date.parse(iso), price];
    const fetchText = respond({
      prices: [
        at("2026-10-31T00:00:00Z", 1), at("2026-11-01T00:00:00Z", 2.123456789), at("2026-12-01T00:00:00Z", null),
        at("2026-12-29T13:35:10Z", 9),
      ],
    });
    const history = await createCoinGecko(fetchText, () => undefined)
      .getHistory!("bitcoin", "EUR", ["2026-09-30", "2026-10-31", "2026-11-30"]);
    expect(history).toEqual([{ date: "2026-10-31", price: "2.12345679" }]);
    expect(fetchText.mock.calls[0]![0]).toContain("/bitcoin/market_chart?vs_currency=eur&days=365");
  });
});

describe("EODHD", () => {
  const listing = (fields: object) => ({
    Code: "VWCE", Exchange: "XETRA", Name: "Vanguard", Type: "ETF", Country: "Germany", Currency: "EUR",
    ISIN: "IE00BK5BQT80", previousClose: 140.5, previousCloseDate: "2026-12-23", ...fields,
  });
  const quote = async (listings: object[], fields: Partial<QuoteRequest>) =>
    (await createEodhd(respond(listings), () => "raktas").getQuotes([request(fields)])).quotes[0];

  it("pagal ISIN parenka tos pačios valiutos kainą likvidesnėje biržoje", async () => {
    const found = await quote(
      [listing({ Exchange: "LSE", Code: "VWRP", Currency: "GBP" }), listing({ Exchange: "F", previousClose: 139 }), listing({})],
      { isin: "IE00BK5BQT80" },
    );
    expect(found).toEqual({ assetId: "a", price: "140.5", currency: "EUR", date: "2026-12-23", reference: "VWCE.XETRA" });
  });
  it("JAV akciją be ISIN randa pagal simbolį, bet kito popieriaus neima", async () => {
    const us = { Code: "MSFT", Exchange: "US", Currency: "USD", ISIN: null, previousClose: 466.63 };
    const msft = { symbol: "MSFT", isin: "US5949181045", currency: "USD" };
    const fetchText = respond([listing({ ...us, Exchange: "LSE", ISIN: "XS2337100320", previousClose: 5 }), listing(us)]);
    const { quotes } = await createEodhd(fetchText, () => "raktas").getQuotes([request(msft)]);
    expect(quotes[0]).toMatchObject({ price: "466.63", reference: "MSFT.US" });
    expect(fetchText.mock.calls[0]![0]).toContain("/MSFT?");
    expect(await quote([listing({ ...us, ISIN: "US0000000001" })], msft)).toBeUndefined();
    // Airijos fondas ir JAV fondas tuo pačiu simboliu yra skirtingi popieriai.
    expect(await quote([listing({ ...us, Code: "JEPQ" })], { symbol: "JEPQ", isin: "IE000U9J8HX9", currency: "USD" })).toBeUndefined();
  });
  it("Londono pensus paverčia svarais", async () => {
    const found = await quote([listing({ Exchange: "LSE", Currency: "GBX", previousClose: 10_123 })], {
      isin: "IE00BK5BQT80", currency: "GBP",
    });
    expect(found).toMatchObject({ price: "101.23", currency: "GBP" });
  });
  it("be ISIN nespėja, kai simbolis reiškia skirtingus popierius, ir nekonvertuoja valiutos", async () => {
    expect(await quote([listing({}), listing({ Exchange: "PA", ISIN: "FR0000000001" })], { symbol: "VWCE" })).toBeUndefined();
    expect(await quote([listing({})], { symbol: "VWCE", currency: "USD" })).toBeUndefined();
    expect(await quote([listing({}), listing({ Code: "VWCE2" })], { symbol: "VWCE" })).toMatchObject({ price: "140.5" });
  });
  it("pagal simbolį siūlo po vieną to paties popieriaus įrašą kiekvienai valiutai", async () => {
    const matches = await createEodhd(
      respond([
        listing({ Exchange: "F" }), listing({}), listing({ Exchange: "SW", Currency: "CHF" }),
        listing({ Exchange: "BA", Currency: "ARS" }), listing({ Code: "VWCE2" }), listing({ Exchange: "CC", ISIN: null, Name: "Moneta" }),
      ]),
      () => "raktas",
    ).findAssets("vwce");
    expect(matches).toEqual([
      { name: "Vanguard", isin: "IE00BK5BQT80", currency: "EUR", venue: "XETRA" },
      { name: "Vanguard", isin: "IE00BK5BQT80", currency: "CHF", venue: "SW" },
    ]);
  });
  it("API raktas nepatenka į podėlio raktą, o 404 reiškia, kad nerasta", async () => {
    const fetchText = vi.fn(async (_url: string, options: FetchOptions) => {
      expect(options.cacheKey).not.toContain("raktas");
      throw new MarketDataError("nerasta", 404);
    });
    expect(await createEodhd(fetchText, () => "raktas").getQuotes([request({})])).toEqual({ quotes: [], error: undefined });
  });
});

describe("ECB kursai", () => {
  const csv = "KEY,CURRENCY,TIME_PERIOD,OBS_VALUE,TITLE\nk,USD,2026-12-24,1.0695,\"US dollar, 2.15 pm\"\nk,GBP,2026-12-23,0.83718,x\n";
  it("apverčia kursą, nes ECB skelbia vieno euro vertę", async () => {
    expect(await getEcbRates(respond(csv), ["USD"], "EUR")).toEqual([{ currency: "USD", rate: "0.935016362786", date: "2026-12-24" }]);
  });
  it("kai bazinė valiuta ne euras, skaičiuoja kryžminį kursą senesne data", async () => {
    expect(await getEcbRates(respond(csv), ["EUR", "GBP"], "USD")).toEqual([
      { currency: "EUR", rate: "1.0695", date: "2026-12-24" },
      { currency: "GBP", rate: "1.27750304594", date: "2026-12-23" },
    ]);
  });
  it("neskelbiamos valiutos praleidžia, o netikėtą atsakymą atmeta", async () => {
    expect(await getEcbRates(respond(csv), ["CHF"], "EUR")).toEqual([]);
    await expect(getEcbRates(respond("<html>"), ["USD"], "EUR")).rejects.toThrow("netikėtas atsakymo formatas");
  });
});

describe("kainų duomenų būsena", () => {
  afterEach(() => vi.unstubAllEnvs());
  const stocks = () => getMarketDataStatus(true).sources.find((s) => s.name === "Akcijos ir ETF")!;
  it("akcijos internetu atnaujinamos tik turint raktą", () => {
    vi.stubEnv("EODHD_API_KEY", "");
    expect(stocks().online).toBe(false);
    expect(getMarketDataStatus(true).message).toBe(
      "Internetu atnaujinama: Bitcoin ir kitos kriptovaliutos, valiutų kursai. Ranka: akcijos ir ETF, pensijų fondai.",
    );
    vi.stubEnv("EODHD_API_KEY", "raktas");
    expect(stocks().online).toBe(true);
  });
  it("išjungus lieka rankinis įvedimas", () => {
    vi.stubEnv("MARKET_DATA_PROVIDER", "manual");
    expect(getMarketDataStatus().enabled).toBe(false);
  });
  it("šaltinis rodo, kas tiksliai rasta", () => {
    expect(priceSourceLabel("COINGECKO:ethereum")).toBe("CoinGecko (ethereum)");
    expect(priceSourceLabel("MANUAL")).toBe("Įvesta rankiniu būdu");
  });
});
