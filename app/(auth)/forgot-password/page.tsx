import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Slaptažodžio atkūrimas" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Slaptažodžio atkūrimas</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">Atsiųsime nuorodą naujam slaptažodžiui sukurti.</p>
      <ForgotPasswordForm />
      <Link href="/login" className="mt-6 py-2 text-sm underline underline-offset-4">Grįžti į prisijungimą</Link>
    </>
  );
}
