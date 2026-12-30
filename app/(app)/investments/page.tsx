import type { Metadata } from "next";
import Link from "next/link";
import { ValuationWarning } from "@/components/dashboard/valuation-warning";
import { AssetDialog } from "@/components/forms/entity-dialogs";
import { TransactionDialog } from "@/components/forms/transaction-dialog";
import { PositionsList } from "@/components/investments/positions-list";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Warning } from "@/components/ui/notice";
import { accountOptions, assetOptions } from "@/lib/data/options";
import { loadPortfolio, toFinanceTransaction } from "@/lib/data/queries";
import { ASSET_TYPES, calculateReceivedDividends, listDividends, listTaxCorrections } from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { ASSET_LABELS } from "@/lib/labels";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Investicijos" };

export default async function InvestmentsPage() {
  const session = await requireSession();
  const { accounts, assets, transactions, summary } = await loadPortfolio(session);
  const baseCurrency = session.workspace.baseCurrency;
  const options = { accounts: accountOptions(accounts), assets: assetOptions(assets), baseCurrency };
  const positions = new Map(summary.positions.map((p) => [p.assetId, p]));
  const noted = transactions.map((t) => ({ ...toFinanceTransaction(t), note: t.note }));
  const dividends = calculateReceivedDividends(listDividends(noted), listTaxCorrections(noted), assets);

  return (
    <>
      <PageHeader title="Investicijos">
        <AssetDialog trigger="Turtas" variant="outline" currency={baseCurrency} />
        {accounts.length > 0 && assets.length > 0 && <TransactionDialog {...options} trigger="Operacija" />}
      </PageHeader>
      <div className="space-y-4">
        <ValuationWarning summary={summary} assets={assets} />
        {accounts.length === 0 && (
          <Warning>
            <p>
              Operacijoms reikia sąskaitos.{" "}
              <Link href="/accounts" className="underline underline-offset-4">Pridėti sąskaitą</Link>
            </p>
          </Warning>
        )}
        {assets.length === 0 && (
          <Card>
            <Empty title="Turto dar nėra">
              Pridėkite akcijas, ETF, Bitcoin, kitas kriptovaliutas ar pensijų fondą, tada įveskite pirkimus.
            </Empty>
          </Card>
        )}
        {ASSET_TYPES.map((type) => {
          const group = assets.filter((a) => a.type === type);
          if (group.length === 0) return null;
          return (
            <Card key={type}>
              <CardHeader className="pb-1">
                <CardTitle>{ASSET_LABELS[type]}</CardTitle>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {formatMoney(summary.valueByType[type].toString(), baseCurrency)}
                </span>
              </CardHeader>
              <PositionsList assets={group} positions={positions} dividends={dividends} options={options} />
            </Card>
          );
        })}
      </div>
    </>
  );
}
