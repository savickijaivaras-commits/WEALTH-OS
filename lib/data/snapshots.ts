import "server-only";
import type { PortfolioSummary } from "@/lib/finance";
import type { Session } from "@/lib/session";

/**
 * Įrašo arba atnaujina dienos momentinę kopiją turto augimo grafikui.
 * Nepilna suvestinė (trūksta kainos ar kurso) neįrašoma, kad neiškreiptų istorijos.
 */
export async function saveSnapshot(session: Session, summary: PortfolioSummary, date: string): Promise<void> {
  if (!summary.isComplete) return;
  const { error } = await session.supabase.from("portfolio_snapshots").upsert(
    {
      workspace_id: session.workspace.id,
      snapshot_date: date,
      base_currency: session.workspace.baseCurrency,
      net_worth: summary.netWorth.toFixed(8),
      portfolio_value: summary.portfolioValue.toFixed(8),
      invested_capital: summary.investedCapital.toFixed(8),
      cash_value: summary.cash.toFixed(8),
      other_assets_value: summary.otherAssets.toFixed(8),
      liabilities_value: summary.liabilities.toFixed(8),
      unrealized_pnl: summary.unrealizedPnL.toFixed(8),
      realized_pnl: summary.realizedPnL.toFixed(8),
      bitcoin_value: summary.valueByType.BITCOIN.toFixed(8),
      pension_value: summary.valueByType.PENSION_FUND.toFixed(8),
      total_return: summary.totalReturn.toFixed(8),
    },
    { onConflict: "workspace_id,snapshot_date" },
  );
  if (error) console.error("Nepavyko įrašyti momentinės kopijos", error);
}
