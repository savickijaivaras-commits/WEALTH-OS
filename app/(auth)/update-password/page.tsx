import type { Metadata } from "next";
import { UpdatePasswordForm } from "@/components/forms/auth-forms";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Naujas slaptažodis" };

export default async function UpdatePasswordPage() {
  const { email } = await requireSession();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Naujas slaptažodis</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">Paskyra: {email}</p>
      <UpdatePasswordForm />
    </>
  );
}
