import type { Metadata } from "next";
import Link from "next/link";
import { SettingsForm } from "@/components/forms/auth-forms";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { IDLE_MINUTES } from "@/lib/idle-lock";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Nustatymai" };

export default async function SettingsPage() {
  const { fullName, email, workspace } = await requireSession();
  return (
    <>
      <PageHeader title="Nustatymai" />
      <Card className="max-w-lg">
        <CardContent className="space-y-5">
          <SettingsForm
            defaultValues={{ fullName, workspaceName: workspace.name, baseCurrency: workspace.baseCurrency }}
          />
          <p className="border-t pt-4 text-sm text-muted-foreground">
            {email}.{" "}
            <Link href="/update-password" className="text-foreground underline underline-offset-4">Pakeisti slaptažodį</Link>
          </p>
          <p className="text-sm text-muted-foreground">
            Programa užsirakina, kai {IDLE_MINUTES} min. nieko nedarote. Atrakinama paskyros slaptažodžiu.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
