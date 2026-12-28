import "server-only";
import { z } from "zod";
import { addDays } from "@/lib/dates";
import { getEcbHistory } from "@/lib/market-data/ecb";
import { fetchText } from "@/lib/market-data/http";
import type { Session } from "@/lib/session";

/** Savaitgaliais ir per šventes kursai neskelbiami, todėl tinka ir iki 7 d. senesnis kursas. */
const MAX_AGE_DAYS = 7;

const rows = z.array(z.object({ rate: z.string() }));

export async function findRate(session: Session, currency: string, date: string): Promise<string | null> {
  const { data, error } = await session.supabase
    .from("exchange_rates")
    .select("rate::text")
    .eq("workspace_id", session.workspace.id)
    .eq("from_currency", currency)
    .eq("to_currency", session.workspace.baseCurrency)
    .lte("rate_date", date)
    .gte("rate_date", addDays(date, -MAX_AGE_DAYS))
    .order("rate_date", { ascending: false })
    .limit(1);
  if (error) throw new Error(`Nepavyko gauti valiutos kurso: ${error.message}`);
  return rows.parse(data)[0]?.rate ?? null;
}

/** Kursai brokerio ataskaitos datoms: oficialus ECB, o jo nesant – įrašytas programoje. Raktas – „USD|2026-01-31“. */
export async function findHistoricalRates(
  session: Session,
  needs: readonly { currency: string; date: string }[],
): Promise<Map<string, string>> {
  const unique = new Map(needs.map((n) => [`${n.currency}|${n.date}`, n]));
  const rates = await getEcbHistory(fetchText, [...unique.values()], session.workspace.baseCurrency).catch((reason: unknown) => {
    console.error("Nepavyko gauti ECB kursų", reason);
    return new Map<string, string>();
  });
  for (const [key, { currency, date }] of unique) {
    if (rates.has(key)) continue;
    const saved = await findRate(session, currency, date);
    if (saved) rates.set(key, saved);
  }
  return rates;
}

/** Operacijose nurodytus kursus įrašo ir į kursų istoriją; esamų (rankinių) įrašų nekeičia. */
export async function rememberRates(
  session: Session,
  rates: readonly { currency: string; date: string; rate: string }[],
): Promise<void> {
  if (rates.length === 0) return;
  const unique = new Map(rates.map((r) => [`${r.currency}|${r.date}`, r]));
  const { error } = await session.supabase.from("exchange_rates").upsert(
    [...unique.values()].map((r) => ({
      workspace_id: session.workspace.id,
      from_currency: r.currency,
      to_currency: session.workspace.baseCurrency,
      rate: r.rate,
      rate_date: r.date,
      source: "TRANSACTION",
    })),
    { onConflict: "workspace_id,from_currency,to_currency,rate_date", ignoreDuplicates: true },
  );
  if (error) console.error("Nepavyko įrašyti kursų istorijos", error);
}
