import type { Metadata } from "next";
import Link from "next/link";
import { DeleteButton } from "@/components/forms/delete-button";
import { TransactionDialog } from "@/components/forms/transaction-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Empty } from "@/components/ui/notice";
import { deleteTransaction } from "@/lib/actions/records";
import { accountOptions, assetOptions, transactionFormValues } from "@/lib/data/options";
import { listAccounts, listAssets, listTransactions, type TransactionRow } from "@/lib/data/queries";
import { dec, TRANSACTION_TYPES } from "@/lib/finance";
import { formatMoney, formatPrice, formatQuantity } from "@/lib/format";
import { TRANSACTION_LABELS } from "@/lib/labels";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Operacijos" };

const PAGE_SIZE = 50;

function describe(t: TransactionRow): { main: string; detail: string | null } {
  if (t.quantity !== null && t.price !== null) {
    return {
      main: formatMoney(dec(t.quantity).times(dec(t.price)).toString(), t.currency),
      detail: `${formatQuantity(t.quantity)} × ${formatPrice(t.price, t.currency)}`,
    };
  }
  if (t.quantity !== null) return { main: `${formatQuantity(t.quantity)} vnt.`, detail: null };
  return { main: formatMoney(t.amount ?? "0", t.currency), detail: null };
}

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const params = await searchParams;
  const session = await requireSession();
  const [accounts, assets, all] = await Promise.all([
    listAccounts(session),
    listAssets(session),
    listTransactions(session),
  ]);

  const type = TRANSACTION_TYPES.find((t) => t === params.type);
  const assetId = assets.find((a) => a.id === params.asset)?.id;
  const filtered = all.filter((t) => (!type || t.type === type) && (!assetId || t.asset_id === assetId));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.page)) || 1));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (n: number) =>
    `/transactions?${new URLSearchParams({ ...(type && { type }), ...(assetId && { asset: assetId }), page: String(n) })}`;

  const options = {
    accounts: accountOptions(accounts),
    assets: assetOptions(assets),
    baseCurrency: session.workspace.baseCurrency,
  };
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const symbol = new Map(assets.map((a) => [a.id, a.symbol]));

  return (
    <>
      <PageHeader title="Operacijos">
        <Button asChild variant="outline"><Link href="/import">CSV importas</Link></Button>
        {accounts.length > 0 && <TransactionDialog {...options} trigger="Operacija" />}
      </PageHeader>

      {all.length > 0 && (
        <form className="mb-4 grid grid-cols-2 gap-2 sm:flex">
          <NativeSelect key={`t${type}`} name="type" defaultValue={type ?? ""} aria-label="Operacijos tipas" className="sm:w-48">
            <option value="">Visos operacijos</option>
            {TRANSACTION_TYPES.map((t) => <option key={t} value={t}>{TRANSACTION_LABELS[t]}</option>)}
          </NativeSelect>
          <NativeSelect key={`a${assetId}`} name="asset" defaultValue={assetId ?? ""} aria-label="Turtas" className="sm:w-48">
            <option value="">Visas turtas</option>
            {assets.map((a) => <option key={a.id} value={a.id}>{a.symbol}</option>)}
          </NativeSelect>
          <Button type="submit" variant="outline" className="col-span-2">Filtruoti</Button>
        </form>
      )}

      <Card>
        {visible.length === 0 ? (
          <Empty title={all.length === 0 ? "Operacijų dar nėra" : "Pagal filtrą operacijų nerasta"}>
            {accounts.length === 0 ? (
              <>Pirmiausia <Link href="/accounts" className="underline underline-offset-4">pridėkite sąskaitą</Link>.</>
            ) : all.length === 0 ? (
              "Įveskite pirmą operaciją arba importuokite jas iš CSV failo."
            ) : null}
          </Empty>
        ) : (
          <ul>
            {visible.map((t) => {
              const { main, detail } = describe(t);
              const label = `${TRANSACTION_LABELS[t.type]}${t.asset_id ? ` ${symbol.get(t.asset_id)}` : ""}`;
              const costs = dec(t.fee).plus(dec(t.tax));
              return (
                <li key={t.id} className="flex items-center gap-2 border-b py-3 pr-2 pl-5 last:border-0" data-testid="transaction">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{label}</p>
                    <p className="text-sm break-words text-muted-foreground">
                      {t.trade_date}, {accountName.get(t.account_id)}
                      {t.note && `. ${t.note}`}
                    </p>
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <p className="font-medium">{main}</p>
                    {detail && <p className="text-muted-foreground">{detail}</p>}
                    {costs.gt(0) && (
                      <p className="text-muted-foreground">Mokesčiai {formatMoney(costs.toString(), t.currency)}</p>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row">
                    <TransactionDialog
                      {...options}
                      trigger={`Redaguoti: ${label}, ${t.trade_date}`}
                      record={{ id: t.id, values: transactionFormValues(t) }}
                    />
                    <DeleteButton id={t.id} name={`${label}, ${t.trade_date}`} action={deleteTransaction} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {pages > 1 && (
        <nav aria-label="Puslapiai" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Button asChild variant="outline"><Link href={pageHref(page - 1)}>Naujesnės</Link></Button> : <span />}
          <span className="text-muted-foreground">{page} iš {pages}</span>
          {page < pages ? <Button asChild variant="outline"><Link href={pageHref(page + 1)}>Senesnės</Link></Button> : <span />}
        </nav>
      )}
    </>
  );
}
