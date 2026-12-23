import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession, type Session } from "@/lib/session";
import type { ActionResult } from "@/types/action";

export function describeDbError(error: PostgrestError): string {
  const oversell = /OVERSELL:(.+):(\d{4}-\d{2}-\d{2})/.exec(error.message);
  if (oversell) {
    return `${oversell[1]}: ${oversell[2]} parduota ar nurašyta daugiau vienetų, nei tuo metu turėta sąskaitoje. Patikrinkite kiekius ir datas.`;
  }
  if (error.message.includes("BASE_CURRENCY_LOCKED")) {
    return "Bazinės valiutos keisti nebegalima, nes jau yra ja apskaičiuotų duomenų.";
  }
  switch (error.code) {
    case "23503":
      return "Įrašas susietas su operacijomis, todėl jo ištrinti ar pakeisti negalima.";
    case "23505":
      return "Toks įrašas jau yra.";
    case "42501":
      return "Neturite teisės atlikti šio veiksmo.";
    default:
      console.error("Duomenų bazės klaida", error);
      return "Nepavyko išsaugoti. Bandykite dar kartą.";
  }
}

export function invalid(error: z.ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
  return { ok: false, error: "Patikrinkite pažymėtus laukus.", fieldErrors };
}

export const NOT_FOUND: ActionResult<never> = { ok: false, error: "Įrašas nerastas arba neturite teisės jo keisti." };

export function refresh() {
  revalidatePath("/", "layout");
}

const idSchema = z.uuid().nullable();

/** Validuoja įvestį ta pačia schema kaip forma ir sukuria arba atnaujina vieną eilutę. */
export async function saveRow<S extends z.ZodType>(options: {
  table: string;
  id: string | null;
  schema: S;
  input: unknown;
  toRow: (value: z.output<S>, session: Session) => Record<string, unknown>;
  onConflict?: string;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const id = idSchema.parse(options.id);
  const parsed = options.schema.safeParse(options.input);
  if (!parsed.success) return invalid(parsed.error);

  const row = { ...options.toRow(parsed.data, session), workspace_id: session.workspace.id };
  const table = session.supabase.from(options.table);
  const { data, error } = await (id
    ? table.update(row).eq("id", id).eq("workspace_id", session.workspace.id)
    : options.onConflict
      ? table.upsert(row, { onConflict: options.onConflict })
      : table.insert(row)
  )
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, error: describeDbError(error) };
  if (!data) return NOT_FOUND;
  refresh();
  return { ok: true, message: "Išsaugota", data: { id: data.id as string } };
}

export async function deleteRow(table: string, rawId: string): Promise<ActionResult> {
  const session = await requireSession();
  const { data, error } = await session.supabase
    .from(table)
    .delete()
    .eq("id", z.uuid().parse(rawId))
    .eq("workspace_id", session.workspace.id)
    .select("id");
  if (error) return { ok: false, error: describeDbError(error) };
  if (data.length === 0) return NOT_FOUND;
  refresh();
  return { ok: true, message: "Ištrinta" };
}
