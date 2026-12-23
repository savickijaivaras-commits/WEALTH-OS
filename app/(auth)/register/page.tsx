import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Registracija" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Nauja paskyra</h1>
      <RegisterForm />
      <Link href="/login" className="mt-6 py-2 text-sm underline underline-offset-4">Jau turiu paskyrą</Link>
    </>
  );
}
