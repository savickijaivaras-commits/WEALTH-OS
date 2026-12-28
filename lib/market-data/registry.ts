import type { AssetType } from "@/lib/finance";
import { createCoinGecko } from "./coingecko";
import { createEodhd } from "./eodhd";
import type { FetchText, MarketDataProvider } from "./provider";

/** Naują tiekėją pridėkite į šį sąrašą. Vienam turto tipui naudojamas pirmas tinkamas tiekėjas. */
export const createProviders = (fetchText: FetchText): MarketDataProvider[] => [
  createCoinGecko(fetchText),
  createEodhd(fetchText),
];

export interface SourceStatus {
  name: string;
  online: boolean;
  detail: string;
}

export interface MarketDataStatus {
  /** false – automatinis atnaujinimas išjungtas nustatymu MARKET_DATA_PROVIDER=manual. */
  enabled: boolean;
  message: string;
  sources: SourceStatus[];
}

export const isMarketDataEnabled = () => process.env.MARKET_DATA_PROVIDER !== "manual";

const GROUPS: { name: string; type: AssetType }[] = [
  { name: "Bitcoin ir kitos kriptovaliutos", type: "CRYPTO" },
  { name: "Akcijos ir ETF", type: "STOCK" },
  { name: "Pensijų fondai", type: "PENSION_FUND" },
];

export function getMarketDataStatus(enabled = isMarketDataEnabled()): MarketDataStatus {
  if (!enabled) {
    return { enabled, message: "Automatinis atnaujinimas išjungtas. Kainas įvedate rankiniu būdu.", sources: [] };
  }
  const providers = createProviders(async () => "");
  const sources = GROUPS.map(({ name, type }): SourceStatus => {
    const provider = providers.find((p) => p.types.includes(type));
    if (!provider) return { name, online: false, detail: "Įvedama ranka" };
    if (!provider.isConfigured()) return { name, online: false, detail: `Reikia ${provider.label} rakto, kol kas ranka` };
    return { name, online: true, detail: `Internetu, ${provider.label}` };
  });
  sources.push({ name: "Valiutų kursai", online: true, detail: "Internetu, Europos Centrinis Bankas" });

  const names = (online: boolean) =>
    sources.filter((s) => s.online === online).map((s) => s.name.toLowerCase().replace("bitcoin", "Bitcoin").replace("etf", "ETF"));
  const manual = names(false);
  return {
    enabled,
    sources,
    message:
      `Internetu atnaujinama: ${names(true).join(", ")}.` + (manual.length > 0 ? ` Ranka: ${manual.join(", ")}.` : ""),
  };
}
