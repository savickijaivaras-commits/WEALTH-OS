/**
 * Automatinių kainų tiekėjo sąsaja. Tiekėjas prijungiamas įgyvendinus šią sąsają
 * ir užregistravus jį lib/market-data/registry.ts – likusi programa nuo jo nepriklauso.
 */
export interface MarketDataProvider {
  /** Stabilus id: rašomas į asset_prices.source ir naudojamas MARKET_DATA_PROVIDER kintamajame. */
  readonly id: string;
  readonly label: string;
  /** Ar yra visi reikalingi API raktai. */
  isConfigured(): boolean;
  /** Grąžina tik realiai gautas kainas; nerasti simboliai praleidžiami, ne užpildomi. */
  getQuotes(requests: readonly QuoteRequest[]): Promise<Quote[]>;
}

export interface QuoteRequest {
  assetId: string;
  symbol: string;
  isin: string | null;
  type: "STOCK" | "ETF" | "BITCOIN" | "CRYPTO" | "PENSION_FUND";
  currency: string;
}

export interface Quote {
  assetId: string;
  /** Dešimtainė eilutė, ne number. */
  price: string;
  currency: string;
  /** Kainos data YYYY-MM-DD. */
  date: string;
}
