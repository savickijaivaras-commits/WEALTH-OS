"use server";

import { requireSession } from "@/lib/session";
import { assetSchema } from "@/lib/validations/finance";
import type { ActionResult } from "@/types/action";
import { describeDbError, saveRow } from "./helpers";

export async function saveAsset(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const result = await saveRow({
    table: "assets",
    id,
    schema: assetSchema,
    input,
    toRow: (v) => ({ type: v.type, symbol: v.symbol, name: v.name, currency: v.currency, isin: v.isin }),
  });
  if (!result.ok || !result.data) return result;

  const { supabase, workspace } = await requireSession();
  const asset = assetSchema.parse(input);
  const pensions = supabase.from("pension_positions");
  const { error } =
    asset.type === "PENSION_FUND"
      ? await pensions.upsert(
          {
            workspace_id: workspace.id,
            asset_id: result.data.id,
            pillar: asset.pillar,
            manager: asset.manager,
          },
          { onConflict: "asset_id" },
        )
      : await pensions.delete().eq("asset_id", result.data.id);
  if (error) {
    return { ok: false, error: `Turtas išsaugotas, bet pensijos pakopos įrašyti nepavyko. ${describeDbError(error)}` };
  }
  return result;
}
