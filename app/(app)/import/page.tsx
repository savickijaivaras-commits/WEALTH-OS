import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "@/components/forms/import-form";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/notice";
import { listAccounts, listAssets } from "@/lib/data/queries";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "CSV importas" };

const COLUMNS: [string, string][] = [
  ["date", "Privaloma. 2026-01-31"],
  ["type", "Privaloma. BUY, SELL, DEPOSIT, WITHDRAWAL, DIVIDEND, FEE, ADJUSTMENT"],
  ["currency", "Privaloma. EUR, USD…"],
  ["account", "Sąskaitos pavadinimas programoje"],
  ["symbol", "Turto simbolis"],
  ["asset_type, asset_name", "Tik naujam turtui: STOCK, ETF, BITCOIN, CRYPTO, PENSION_FUND ir pavadinimas"],
  ["quantity, price", "Pirkimui ir pardavimui"],
  ["amount", "Įmokai, išėmimui, dividendams, mokesčiui"],
  ["fee, tax", "Komisiniai ir išskaityti dividendų mokesčiai"],
  ["fx_rate", "Kiek bazinės valiutos vertas 1 operacijos valiutos vienetas"],
  ["note", "Pastaba"],
];

export default async function ImportPage() {
  const session = await requireSession();
  const [accounts, assets] = await Promise.all([listAccounts(session), listAssets(session)]);
  return (
    <>
      <PageHeader title="CSV importas" />
      <div className="grid items-start gap-4 xl:grid-cols-[3fr_2fr]">
        <Card>
          {accounts.length === 0 ? (
            <Empty title="Pirmiausia reikia sąskaitos">
              <Link href="/accounts" className="underline underline-offset-4">Pridėti sąskaitą</Link>
            </Empty>
          ) : (
            <CardContent>
              <ImportForm
                accounts={accounts.map(({ id, name, track_cash }) => ({ id, name, track_cash }))}
                assets={assets.map(({ id, symbol }) => ({ id, symbol }))}
              />
            </CardContent>
          )}
        </Card>
        <Card>
          <CardHeader><CardTitle>Failo stulpeliai</CardTitle></CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              Tą patį failą galima importuoti pakartotinai: jau įrašytos operacijos praleidžiamos. Jei yra bent viena klaida,
              neimportuojama nė viena operacija.
            </p>
            <dl className="space-y-2.5">
              {COLUMNS.map(([name, text]) => (
                <div key={name}>
                  <dt><code>{name}</code></dt>
                  <dd className="text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
            <a href="/wealth-os-template.csv" download className="inline-block underline underline-offset-4">Atsisiųsti tuščią šabloną</a>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
