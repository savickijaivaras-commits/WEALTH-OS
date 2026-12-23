import type { MarketDataProvider } from "./provider";

/** V1 automatinio tiekėjo nėra. Naują tiekėją pridėkite į šį sąrašą. */
const providers: readonly MarketDataProvider[] = [];

export type MarketDataStatus =
  | { state: "MANUAL"; message: string }
  | { state: "MISCONFIGURED"; message: string }
  | { state: "READY"; provider: MarketDataProvider; message: string };

export function getMarketDataStatus(
  selected: string | undefined = process.env.MARKET_DATA_PROVIDER,
  available: readonly MarketDataProvider[] = providers,
): MarketDataStatus {
  if (!selected) {
    return { state: "MANUAL", message: "Automatinis atnaujinimas neprijungtas. Kainas įvedate rankiniu būdu." };
  }
  const provider = available.find((p) => p.id === selected);
  if (!provider) return { state: "MISCONFIGURED", message: `Kainų tiekėjas „${selected}“ neįdiegtas.` };
  if (!provider.isConfigured()) {
    return { state: "MISCONFIGURED", message: `${provider.label}: trūksta API rakto.` };
  }
  return { state: "READY", provider, message: `Prijungtas tiekėjas: ${provider.label}.` };
}
