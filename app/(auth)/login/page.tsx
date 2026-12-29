import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { LoginForm } from "@/components/forms/auth-forms";
import { IDLE_MINUTES, LOCKED_EMAIL_COOKIE } from "@/lib/idle-lock";

export const metadata: Metadata = { title: "Prisijungimas" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, locked } = await searchParams;
  const email = (await cookies()).get(LOCKED_EMAIL_COOKIE)?.value ?? "";
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">{locked ? "Užrakinta" : "Prisijungimas"}</h1>
      {locked && (
        <p role="status" className="mb-5 text-sm text-muted-foreground">
          {IDLE_MINUTES} min. nieko nedarėte, todėl programa užsirakino. Įveskite slaptažodį ir tęskite.
        </p>
      )}
      {error === "link" && (
        <p role="alert" className="mb-5 rounded-lg border border-primary/60 bg-primary/15 p-4 text-sm">
          Nuoroda nebegalioja arba atidaryta kitoje naršyklėje. Pabandykite prisijungti arba užsisakykite naują.
        </p>
      )}
      <LoginForm email={email} submitLabel={locked ? "Atrakinti" : "Prisijungti"} />
      <div className="mt-6 flex justify-between text-sm">
        <Link href="/register" className="py-2 underline underline-offset-4">Sukurti paskyrą</Link>
        <Link href="/forgot-password" className="py-2 underline underline-offset-4">Pamiršau slaptažodį</Link>
      </div>
    </>
  );
}
