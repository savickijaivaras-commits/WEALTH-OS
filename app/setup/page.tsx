import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { supabaseEnv } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Paruošimas" };
export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (supabaseEnv()) redirect("/login");
  return (
    <main className="mx-auto max-w-xl px-5 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Prijunkite Supabase</h1>
      <p className="mt-2 text-muted-foreground">Programa veiks, kai bus nurodyti šie aplinkos kintamieji:</p>
      <pre className="mt-5 overflow-x-auto rounded-lg border bg-card p-4 text-sm">
        {"NEXT_PUBLIC_SUPABASE_URL\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY\nNEXT_PUBLIC_SITE_URL"}
      </pre>
      <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm">
        <li>Supabase projekte atidarykite Project Settings → API Keys.</li>
        <li>Nukopijuokite projekto URL ir publishable raktą į <code>.env.local</code> arba talpinimo platformos nustatymus.</li>
        <li>Supabase SQL Editor lange paleiskite failą <code>supabase/setup.sql</code>.</li>
        <li>Paleiskite programą iš naujo. Išsamiau – README.md.</li>
      </ol>
    </main>
  );
}
