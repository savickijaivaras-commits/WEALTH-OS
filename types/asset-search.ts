import type { AssetMatch } from "@/lib/market-data/provider";

export interface AssetSearchResult {
  matches: AssetMatch[];
  /** Vartotojui skirtas paaiškinimas, kodėl nieko nerasta. */
  message?: string;
}
