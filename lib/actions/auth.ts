"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACTIVE_COOKIE, activeCookieOptions, LOCKED_EMAIL_COOKIE } from "@/lib/idle-lock";
import { requireSession } from "@/lib/session";
import { siteUrl } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { forgotPasswordSchema, loginSchema, registerSchema, updatePasswordSchema } from "@/lib/validations/auth";
import { settingsSchema } from "@/lib/validations/finance";
import type { ActionResult } from "@/types/action";
import { describeDbError, invalid, refresh } from "./helpers";

function describeAuthError(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "invalid_credentials":
      return "Neteisingas el. paštas arba slaptažodis.";
    case "email_not_confirmed":
      return "Pirmiausia patvirtinkite el. paštą – nuoroda išsiųsta registracijos metu.";
    case "weak_password":
      return "Slaptažodis per silpnas. Pasirinkite ilgesnį ar sudėtingesnį.";
    case "same_password":
      return "Naujas slaptažodis turi skirtis nuo dabartinio.";
    case "signup_disabled":
      return "Registracija šiuo metu išjungta.";
    case "user_already_exists":
    case "email_exists":
      return "Nepavyko užregistruoti. Jei paskyrą jau turite, prisijunkite.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Per daug bandymų. Palaukite kelias minutes.";
    default:
      console.error("Autentifikacijos klaida", error.code, error.message);
      return "Nepavyko. Bandykite dar kartą.";
  }
}

async function startActivity() {
  (await cookies()).set(ACTIVE_COOKIE, "1", activeCookieOptions);
}

export async function login(input: unknown): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: describeAuthError(error) };
  await startActivity();
  redirect("/dashboard");
}

export async function register(input: unknown): Promise<ActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { email, password, fullName } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName }, emailRedirectTo: `${siteUrl()}/auth/callback` },
  });
  if (error) return { ok: false, error: describeAuthError(error) };
  if (data.session) {
    await startActivity();
    redirect("/dashboard");
  }
  return { ok: true, message: "Išsiuntėme patvirtinimo nuorodą. Atidarykite ją šioje naršyklėje." };
}

export async function requestPasswordReset(input: unknown): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/callback?next=/update-password`,
  });
  if (error) return { ok: false, error: describeAuthError(error) };
  // Atsakymas vienodas, nesvarbu, ar tokia paskyra yra.
  return { ok: true, message: "Jei tokia paskyra yra, išsiuntėme nuorodą. Atidarykite ją šioje naršyklėje." };
}

export async function updatePassword(input: unknown): Promise<ActionResult> {
  const parsed = updatePasswordSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase } = await requireSession();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: describeAuthError(error) };
  await supabase.auth.signOut({ scope: "others" });
  redirect("/dashboard");
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  const store = await cookies();
  store.delete(ACTIVE_COOKIE);
  store.delete({ name: LOCKED_EMAIL_COOKIE, path: "/login" });
  redirect("/login");
}

export async function saveSettings(input: unknown): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { supabase, userId, workspace } = await requireSession();
  const v = parsed.data;
  const updated = await supabase
    .from("workspaces")
    .update({ name: v.workspaceName, base_currency: v.baseCurrency })
    .eq("id", workspace.id);
  if (updated.error) return { ok: false, error: describeDbError(updated.error) };
  const profile = await supabase.from("profiles").update({ full_name: v.fullName }).eq("id", userId);
  if (profile.error) return { ok: false, error: describeDbError(profile.error) };
  refresh();
  return { ok: true, message: "Nustatymai išsaugoti" };
}
