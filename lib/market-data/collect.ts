import { MarketDataError, type Quote, type QuoteResult } from "./provider";

/** Sudeda pavykusias dalis; nepavykusių priežastį grąžina kaip klaidą. */
export function collect(results: PromiseSettledResult<Quote[]>[]): QuoteResult {
  const failure = results.find((r) => r.status === "rejected");
  return {
    quotes: results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
    error: failure && describeFailure(failure.reason),
  };
}

export function describeFailure(reason: unknown): string {
  if (reason instanceof MarketDataError) return reason.message;
  console.error("Kainų tiekėjo klaida", reason);
  return "netikėta klaida";
}
