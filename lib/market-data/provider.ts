import type { AssetType } from "@/lib/finance";

/**
 * Automatinių kainų tiekėjo sąsaja. Tiekėjas prijungiamas įgyvendinus šią sąsają
 * ir užregistravus jį lib/market-data/registry.ts – likusi programa nuo jo nepriklauso.
 */
export interface MarketDataProvider {
  /** Stabilus id: rašomas į asset_prices.source. */
  readonly id: string;
  readonly label: string;
  readonly types: readonly AssetType[];
  /** Ar yra visi reikalingi API raktai. */
  isConfigured(): boolean;
  /** Grąžina tik realiai gautas kainas; nerasti simboliai praleidžiami, ne užpildomi. */
  getQuotes(requests: readonly QuoteRequest[]): Promise<QuoteResult>;
  /** Turtas, kurio simbolis tiksliai sutampa; tinkamiausias pirmas. */
  findAssets(symbol: string): Promise<AssetMatch[]>;
  /** Praeities kainos nurodytų dienų pabaigoje. reference – iš getQuotes. Dienos, kurių tiekėjas neturi, praleidžiamos. */
  getHistory?(reference: string, currency: string, dates: readonly string[]): Promise<{ date: string; price: string }[]>;
  /** Kiek dienų atgal tiekėjas teikia praeities kainas. */
  readonly historyDays?: number;
}

export interface QuoteRequest {
  assetId: string;
  symbol: string;
  isin: string | null;
  type: AssetType;
  currency: string;
}

export interface AssetMatch {
  name: string;
  isin: string | null;
  /** null – kaina gaunama bet kuria valiuta (kriptovaliutos). */
  currency: string | null;
  /** Biržos kodas arba kitas paaiškinimas, padedantis atskirti atitikmenis. */
  venue: string;
}

export interface QuoteResult {
  quotes: Quote[];
  /** Klaida, dėl kurios dalies kainų gauti nepavyko. */
  error?: string;
}

export interface Quote {
  assetId: string;
  /** Dešimtainė eilutė, ne number. */
  price: string;
  currency: string;
  /** Kainos data YYYY-MM-DD. */
  date: string;
  /** Kas tiksliai rasta pas tiekėją, pvz., „ethereum“ ar „VWCE.XETRA“. Rodoma vartotojui. */
  reference: string;
}

/** Klaida su vartotojui skirtu pranešimu. */
export class MarketDataError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export interface FetchOptions {
  /** Kas unikaliai apibūdina užklausą. Be API raktų. */
  cacheKey: string;
  /** Kiek laiko tas pats atsakymas naudojamas pakartotinai. */
  ttlSeconds: number;
  timeoutSeconds: number;
  headers?: Record<string, string>;
}

export type FetchText = (url: string, options: FetchOptions) => Promise<string>;
