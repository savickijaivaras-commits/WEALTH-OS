import { NextResponse } from "next/server";
import { refreshMarketData } from "@/lib/data/refresh";
import { isMarketDataEnabled } from "@/lib/market-data/registry";
import { requireSession } from "@/lib/session";
import type { PriceRefreshResult } from "@/types/price-refresh";

export const maxDuration = 60;

/**
 * Atskiras maršrutas, o ne serverio veiksmas: Next.js veiksmus vykdo po vieną,
 * tad lėtas kainų tiekėjas stabdytų vartotojo išsaugojimus.
 */
export async function POST() {
  const session = await requireSession();
  if (!isMarketDataEnabled()) return NextResponse.json({ updated: 0, problems: [] } satisfies PriceRefreshResult);
  try {
    return NextResponse.json(await refreshMarketData(session));
  } catch (error) {
    console.error("Kainų atnaujinimo klaida", error);
    return NextResponse.json({ error: "Nepavyko atnaujinti kainų." }, { status: 500 });
  }
}
