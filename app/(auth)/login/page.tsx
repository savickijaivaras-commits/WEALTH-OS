import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Prisijungimas" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Prisijungimas</h1>
      {error === "link" && (
        <p role="alert" className="mb-5 rounded-lg bg-warning-surface p-4 text-sm text-warning-foreground">
          Nuoroda nebegalioja arba atidaryta kitoje naršyklėje. Pabandykite prisijungti arba užsisakykite naują.
        </p>
      )}
      <LoginForm />
      <div className="mt-6 flex justify-between text-sm">
        <Link href="/register" className="py-2 underline underline-offset-4">Sukurti paskyrą</Link>
        <Link href="/forgot-password" className="py-2 underline underline-offset-4">Pamiršau slaptažodį</Link>
      </div>
    </>
  );
}
