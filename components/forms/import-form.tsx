"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Warning } from "@/components/ui/notice";
import { importTransactions } from "@/lib/actions/transactions";
import { parseTransactionsCsv, type CsvContext } from "@/lib/csv/parse";
import { formatMoney, formatPrice, formatQuantity } from "@/lib/format";
import { TRANSACTION_LABELS } from "@/lib/labels";

const PREVIEW_ROWS = 10;

export function ImportForm({ accounts, assets }: Pick<CsvContext, "accounts" | "assets">) {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [accountId, setAccountId] = useState(accounts.length === 1 ? accounts[0]!.id : "");
  const [replace, setReplace] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const parsed = useMemo(
    () => (file ? parseTransactionsCsv(file.text, { accounts, assets, defaultAccountId: accountId || null }) : null),
    [file, accounts, assets, accountId],
  );

  const statement = parsed?.statement;

  const choose = async (selected: File | undefined) => {
    setError(null);
    setWarning(null);
    setReplace(false);
    if (!selected) return setFile(null);
    if (selected.size > 3_000_000) {
      setFile(null);
      return setError("Failas per didelis (daugiausia 3 MB).");
    }
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await selected.arrayBuffer());
      setFile({ name: selected.name, text });
    } catch {
      setFile(null);
      setError("Failas nėra UTF-8 koduotės. „Excel“ programoje rinkitės „CSV UTF-8“.");
    }
  };

  const submit = () =>
    startTransition(async () => {
      if (!file) return;
      setError(null);
      const result = await importTransactions(file.text, accountId || null, replace);
      if (!result.ok) return setError(result.error);
      toast.success(result.message);
      setWarning(result.data?.warning ?? null);
      setReplace(false);
      setFile(null);
      setInputKey((key) => key + 1);
    });

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="csv-file" className="text-sm font-medium">CSV failas</label>
          <Input
            key={inputKey}
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            className="py-2"
            onChange={(event) => choose(event.target.files?.[0])}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="csv-account" className="text-sm font-medium">Sąskaita, jei faile nenurodyta</label>
          <NativeSelect id="csv-account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            <option value="">Nepasirinkta</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </NativeSelect>
        </div>
      </div>

      {warning && <Warning><p>{warning}</p></Warning>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {parsed && parsed.errors.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
          <p className="font-medium">Šio failo importuoti dar negalima</p>
          <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {parsed.errors.slice(0, 100).map((e, index) => (
              <li key={index}>{e.line > 0 && `${e.line} eilutė. `}{e.message}</li>
            ))}
          </ul>
        </div>
      )}

      {parsed && parsed.errors.length === 0 && (
        <>
          {statement && (
            <div className="rounded-lg border p-4 text-sm">
              <p className="font-medium">IBKR ataskaita, {statement.start} – {statement.end}</p>
              <p className="mt-1 text-muted-foreground">
                Operacijos sutampa su ataskaitos likučiais. Pinigai laikotarpio pabaigoje:{" "}
                {[...statement.closing.cash].map(([currency, balance]) => formatMoney(balance.toString(), currency)).join(", ") || "nėra"}.
              </p>
              <label className="mt-3 flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-4 shrink-0"
                  checked={replace}
                  onChange={(event) => setReplace(event.target.checked)}
                />
                Pakeisti anksčiau įrašytas šio laikotarpio operacijas
              </label>
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr className="border-b">
                  {["Data", "Operacija", "Turtas", "Kiekis", "Kaina arba suma"].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, PREVIEW_ROWS).map(({ line, symbol, input }) => (
                  <tr key={line} className="border-b last:border-0">
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">{input.tradeDate}</td>
                    <td className="px-3 py-2">{TRANSACTION_LABELS[input.type]}</td>
                    <td className="px-3 py-2">{symbol ?? input.note ?? "–"}</td>
                    <td className="px-3 py-2 tabular-nums">{input.quantity ? formatQuantity(input.quantity) : "–"}</td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                      {input.price ?? input.amount ? formatPrice((input.price ?? input.amount)!, input.currency) : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted-foreground">
            Rasta operacijų: {parsed.rows.length}
            {parsed.rows.length > PREVIEW_ROWS && `, rodomos pirmos ${PREVIEW_ROWS}`}.
            {parsed.newAssets.length > 0 && ` Bus sukurtas naujas turtas: ${parsed.newAssets.map((a) => a.symbol).join(", ")}.`}
          </p>
          <Button onClick={submit} disabled={pending || parsed.rows.length === 0}>
            {pending ? "Importuojama…" : "Importuoti operacijas"}
          </Button>
        </>
      )}
    </div>
  );
}
