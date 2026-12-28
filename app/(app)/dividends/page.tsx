import type { Metadata } from "next";
import { ValuationWarning } from "@/components/dashboard/valuation-warning";
import { DividendReport } from "@/components/dividends/dividend-report";
import { PageHeader } from "@/components/layout/page-header";
import { loadPortfolio, toFinanceTransaction } from "@/lib/data/queries";
import { todayIso } from "@/lib/dates";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Dividendai" };

export default async function DividendsPage() {
  const session = await requireSession();
  const { summary, assets, transactions, rates } = await loadPortfolio(session);
  return (
    <>
      <PageHeader title="Dividendai" />
      <div className="space-y-2.5">
        <ValuationWarning summary={summary} assets={assets} />
        <DividendReport
          transactions={transactions.map((t) => ({ ...toFinanceTransaction(t), note: t.note }))}
          positions={summary.positions}
          assets={assets}
          rates={new Map(rates.map((r) => [r.from_currency, r.rate]))}
          currency={session.workspace.baseCurrency}
          today={todayIso()}
        />
      </div>
    </>
  );
}
