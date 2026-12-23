import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseEnv } from "./env";

/** Kiekvienai užklausai kuriamas naujas klientas; jis veikia prisijungusio vartotojo (RLS) teisėmis. */
export async function createClient() {
  const env = supabaseEnv();
  if (!env) redirect("/setup");
  const cookieStore = await cookies();

  return createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Component negali rašyti slapukų; sesiją atnaujina proxy.ts.
        }
      },
    },
  });
}
