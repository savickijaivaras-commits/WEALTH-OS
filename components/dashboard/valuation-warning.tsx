import Link from "next/link";
import { Warning } from "@/components/ui/notice";
import type { PortfolioSummary } from "@/lib/finance";
import type { Asset } from "@/lib/data/queries";

/** Aiškiai parodo, kodėl suma nepilna, užuot trūkstamą vertę laikius nuliu. */
export function ValuationWarning({ summary, assets }: { summary: PortfolioSummary; assets: readonly Asset[] }) {
  if (summary.isComplete) return null;
  const symbol = new Map(assets.map((a) => [a.id, a.symbol]));
  const withoutPrice = summary.missing.filter((m) => m.reason === "PRICE").map((m) => symbol.get(m.assetId));
  return (
    <Warning>
      <p className="font-medium">Sumos nepilnos, trūksta duomenų</p>
      {withoutPrice.length > 0 && <p>Nėra kainos: {withoutPrice.join(", ")}.</p>}
      {summary.missingCurrencies.length > 0 && <p>Nėra valiutos kurso: {summary.missingCurrencies.join(", ")}.</p>}
      <Link href="/prices" className="inline-block underline underline-offset-4">Įvesti trūkstamus duomenis</Link>
    </Warning>
  );
}
