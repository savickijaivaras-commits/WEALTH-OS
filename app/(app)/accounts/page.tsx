import type { Metadata } from "next";
import { DeleteButton } from "@/components/forms/delete-button";
import { AccountDialog, CashBalanceDialog } from "@/components/forms/entity-dialogs";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/notice";
import { deleteAccount, deleteCashBalance } from "@/lib/actions/records";
import { accountOptions } from "@/lib/data/options";
import { loadPortfolio } from "@/lib/data/queries";
import { formatMoney } from "@/lib/format";
import { ACCOUNT_LABELS } from "@/lib/labels";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Sąskaitos" };

export default async function AccountsPage() {
  const session = await requireSession();
  const { accounts, cashBalances, summary } = await loadPortfolio(session);
  const baseCurrency = session.workspace.baseCurrency;
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));

  return (
    <>
      <PageHeader title="Sąskaitos">
        {accounts.length > 0 && (
          <CashBalanceDialog trigger="Likutis" variant="outline" accounts={accountOptions(accounts)} currency={baseCurrency} />
        )}
        <AccountDialog trigger="Sąskaita" currency={baseCurrency} />
      </PageHeader>
      <div className="space-y-4">
        <Card>
          {accounts.length === 0 ? (
            <Empty title="Sąskaitų dar nėra">
              Sąskaita – tai vieta, kur laikote pinigus ar investicijas: brokeris, bankas, kriptovaliutų birža, pensijų fondas.
            </Empty>
          ) : (
            <ul>
              {accounts.map((a) => {
                const balances = summary.cashBalances.filter((c) => c.accountId === a.id);
                return (
                  <li key={a.id} className="flex items-center gap-3 border-b py-3 pr-2 pl-5 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{a.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {ACCOUNT_LABELS[a.type]}
                        {a.institution && `, ${a.institution}`}.{" "}
                        {a.track_cash ? "Likutis iš operacijų" : "Likutis įvedamas rankiniu būdu"}
                      </p>
                    </div>
                    <div className="text-right font-medium tabular-nums" data-testid={`cash-${a.name}`}>
                      {balances.length === 0 && formatMoney(0, a.currency)}
                      {balances.map((b) => <p key={b.currency}>{formatMoney(b.balance.toString(), b.currency)}</p>)}
                    </div>
                    <div className="flex flex-col sm:flex-row">
                      <AccountDialog
                        trigger={`Redaguoti: ${a.name}`}
                        record={{
                          id: a.id,
                          values: {
                            name: a.name,
                            type: a.type,
                            institution: a.institution ?? "",
                            currency: a.currency,
                            trackCash: a.track_cash,
                          },
                        }}
                      />
                      <DeleteButton id={a.id} name={a.name} action={deleteAccount} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        {cashBalances.length > 0 && (
          <Card>
            <CardHeader className="pb-2"><CardTitle>Rankiniu būdu įvesti likučiai</CardTitle></CardHeader>
            <ul>
              {cashBalances.map((c) => (
                <li key={c.id} className="flex items-center gap-3 border-b py-2 pr-2 pl-5 text-sm last:border-0">
                  <p className="min-w-0 flex-1">
                    {accountName.get(c.account_id)} <span className="text-muted-foreground">{c.as_of}</span>
                  </p>
                  <p className="tabular-nums">{formatMoney(c.balance, c.currency)}</p>
                  <DeleteButton id={c.id} name={`${accountName.get(c.account_id)} ${c.as_of}`} action={deleteCashBalance} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
