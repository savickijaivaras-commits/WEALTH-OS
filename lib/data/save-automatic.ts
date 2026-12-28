import { z } from "zod";
import { dec } from "@/lib/finance";
import type { Session } from "@/lib/session";

interface Target {
  table: "asset_prices" | "exchange_rates";
  /** Stulpelis, kuris kartu su data nusako įrašą. */
  key: string;
  date: string;
  value: string;
  onConflict: string;
  scope?: Record<string, string>;
}

const existingRow = z.object({ key: z.string(), date: z.string(), value: z.string(), source: z.string() });

/**
 * Įrašo automatiškai gautas dienos reikšmes ir grąžina, kiek jų pasikeitė.
 * Tos pačios dienos rankinis įrašas niekada neperrašomas.
 */
export async function saveAutomatic(
  { supabase, workspace }: Pick<Session, "supabase" | "workspace">,
  target: Target,
  rows: readonly Record<string, string>[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const fail = (error: { message: string } | null) => {
    if (error) throw new Error(`Nepavyko įrašyti automatinių kainų: ${error.message}`);
  };
  const unique = (column: string) => [...new Set(rows.map((r) => r[column]!))];

  const existing = await supabase
    .from(target.table)
    .select(`key:${target.key}, date:${target.date}, value:${target.value}::text, source`)
    .match({ workspace_id: workspace.id, ...target.scope })
    .in(target.key, unique(target.key))
    .in(target.date, unique(target.date));
  fail(existing.error);
  const known = new Map(z.array(existingRow).parse(existing.data).map((r) => [`${r.key}|${r.date}`, r]));
  const current = (row: Record<string, string>) => known.get(`${row[target.key]}|${row[target.date]}`);

  let changed = 0;
  const fresh = rows.filter((r) => !current(r));
  if (fresh.length > 0) {
    // Jei tuo pat metu atsirado rankinis įrašas, jis lieka.
    const { data, error } = await supabase
      .from(target.table)
      .upsert(fresh, { onConflict: target.onConflict, ignoreDuplicates: true })
      .select("id");
    fail(error);
    changed += data?.length ?? 0;
  }
  const outdated = rows.filter((r) => {
    const old = current(r);
    return old && old.source !== "MANUAL" && !dec(old.value).eq(dec(r[target.value]));
  });
  const updates = await Promise.all(
    outdated.map((row) =>
      supabase
        .from(target.table)
        .update(row)
        .match({
          workspace_id: workspace.id,
          ...target.scope,
          [target.key]: row[target.key],
          [target.date]: row[target.date],
        })
        .neq("source", "MANUAL")
        .select("id"),
    ),
  );
  for (const { data, error } of updates) {
    fail(error);
    changed += data?.length ?? 0;
  }
  return changed;
}
