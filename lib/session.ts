import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const membershipSchema = z.object({
  role: z.enum(["OWNER", "EDITOR", "VIEWER"]),
  workspaces: z.object({ id: z.uuid(), name: z.string(), base_currency: z.string() }),
});

/** Prisijungęs vartotojas ir jo workspace. Kviečiama kiekviename apsaugotame puslapyje ir veiksme. */
export const requireSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) redirect("/login");

  const [memberships, profile] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("role, workspaces(id, name, base_currency)")
      .eq("user_id", claims.sub)
      .order("created_at"),
    supabase.from("profiles").select("full_name").eq("id", claims.sub).maybeSingle(),
  ]);
  if (memberships.error) throw new Error(`Nepavyko įkelti workspace: ${memberships.error.message}`);
  if (profile.error) throw new Error(`Nepavyko įkelti profilio: ${profile.error.message}`);

  const all = z.array(membershipSchema).parse(memberships.data);
  // V1 rodomas vienas workspace: pirmenybė savam, o ne tam, į kurį vartotojas pakviestas.
  const active = all.find((m) => m.role === "OWNER") ?? all[0];
  if (!active) throw new Error("Vartotojas neturi workspace. Patikrinkite, ar pritaikytos visos migracijos.");

  return {
    supabase,
    userId: claims.sub,
    email: claims.email ?? "",
    fullName: (profile.data?.full_name as string | null | undefined) ?? "",
    workspace: {
      id: active.workspaces.id,
      name: active.workspaces.name,
      baseCurrency: active.workspaces.base_currency,
    },
  };
});

export type Session = Awaited<ReturnType<typeof requireSession>>;
