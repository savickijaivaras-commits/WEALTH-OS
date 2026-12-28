import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ASSET_TYPES } from "@/lib/finance";
import { describeFailure } from "@/lib/market-data/collect";
import { fetchText } from "@/lib/market-data/http";
import { createProviders, isMarketDataEnabled } from "@/lib/market-data/registry";
import { requireSession } from "@/lib/session";
import type { AssetSearchResult } from "@/types/asset-search";

const querySchema = z.object({ type: z.enum(ASSET_TYPES), symbol: z.string().trim().min(1).max(40) });

const reply = (result: AssetSearchResult) =>
  NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });

/** Pagal simbolį randa turto pavadinimą, ISIN ir valiutą. */
export async function GET(request: NextRequest) {
  await requireSession();
  const query = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return NextResponse.json({ error: "Neteisinga užklausa" }, { status: 400 });
  const provider = createProviders(fetchText).find((p) => p.types.includes(query.data.type));
  if (!provider || !isMarketDataEnabled()) return reply({ matches: [] });
  if (!provider.isConfigured()) {
    return reply({ matches: [], message: `Pavadinimas pagal simbolį bus randamas pridėjus ${provider.label} raktą.` });
  }
  try {
    const matches = await provider.findAssets(query.data.symbol);
    return reply(matches.length > 0 ? { matches } : { matches, message: "Pagal šį simbolį nieko nerasta. Įveskite patys." });
  } catch (error) {
    return reply({ matches: [], message: `Pavadinimo rasti nepavyko: ${describeFailure(error)}.` });
  }
}
