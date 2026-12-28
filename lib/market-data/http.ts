import "server-only";
import { unstable_cache } from "next/cache";
import { MarketDataError, type FetchText } from "./provider";

function describeStatus(status: number): string {
  if (status === 401 || status === 403) return "tiekėjas atmetė API raktą";
  if (status === 402 || status === 429) return "pasiektas užklausų limitas, bandykite vėliau";
  return `tiekėjas atsakė klaida ${status}`;
}

/**
 * Laiko tarpsnio numeris yra podėlio rakto dalis, todėl pasibaigus tarpsniui iškart
 * gaunami nauji duomenys. Vien `revalidate` pirmam lankytojui dar grąžintų senus.
 * Klaidos į podėlį nepatenka.
 */
export const fetchText: FetchText = (url, { cacheKey, ttlSeconds, timeoutSeconds, headers }) => {
  const slot = Math.floor(Date.now() / 1000 / ttlSeconds);
  const load = async () => {
    let response: Response;
    let body: string;
    try {
      response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(timeoutSeconds * 1000) });
      body = await response.text();
    } catch {
      // Pirminė klaida neperduodama: joje gali būti adresas su API raktu.
      throw new MarketDataError("tiekėjas nepasiekiamas");
    }
    if (!response.ok) throw new MarketDataError(describeStatus(response.status), response.status);
    return body;
  };
  return unstable_cache(load, ["market-data", cacheKey, String(slot)], { revalidate: ttlSeconds * 2 })();
};
