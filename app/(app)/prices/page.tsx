import type { Metadata } from "next";
import { CoinGeckoCredit } from "@/components/dashboard/coingecko-credit";
import { PriceRefresh } from "@/components/dashboard/price-refresh";
import { ValuationWarning } from "@/components/dashboard/valuation-warning";
import { ExchangeRateDialog, PriceDialog } from "@/components/forms/entity-dialogs";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/notice";
import { assetOptions } from "@/lib/data/options";
import { loadPortfolio } from "@/lib/data/queries";
import { daysBetween, todayIso } from "@/lib/dates";
import { formatPrice, formatQuantity } from "@/lib/format";
import { priceSourceLabel } from "@/lib/labels";
import { getMarketDataStatus } from "@/lib/market-data/registry";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Kainos" };

function age(date: string, today: string) {
  const days = daysBetween(date, today);
  return days === 0 ? "šiandien" : days === 1 ? "vakar" : `prieš ${days} d.`;
}

export default async function PricesPage() {
  const session = await requireSession();
  const { assets, rates, quotes: stored, summary } = await loadPortfolio(session);
  const quotes = new Map(summary.positions.map((p) => [p.assetId, p.quote]));
  const status = getMarketDataStatus();
  const today = todayIso();
  const baseCurrency = session.workspace.baseCurrency;

  return (
    <>
      <PageHeader title="Kainos">
        <ExchangeRateDialog trigger="Valiutos kursas" variant="outline" baseCurrency={baseCurrency} />
        {assets.length > 0 && <PriceDialog trigger="Kaina" assets={assetOptions(assets)} currency={baseCurrency} />}
      </PageHeader>
      <div className="space-y-4">
        <ValuationWarning summary={summary} assets={assets} />
        <Card>
          <CardHeader><CardTitle>Duomenų atnaujinimas</CardTitle></CardHeader>
          <CardContent className="pt-2" data-testid="market-data-status">
            {status.enabled ? (
              <>
                <dl className="mb-4 text-[0.9375rem]">
                  {status.sources.map((s) => (
                    <div key={s.name} className="flex items-baseline justify-between gap-4 border-b py-2.5 last:border-0">
                      <dt>{s.name}</dt>
                      <dd className="text-right text-muted-foreground">{s.detail}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-wrap items-center gap-3"><PriceRefresh showProblems /></div>
                <CoinGeckoCredit />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{status.message}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle>Turto kainos</CardTitle></CardHeader>
          {assets.length === 0 ? (
            <Empty title="Turto dar nėra" />
          ) : (
            <ul>
              {assets.map((a) => {
                // Turtas be operacijų į suvestinę neįeina, bet jo kaina jau gali būti gauta.
                const quote = quotes.get(a.id) ?? stored.get(a.id);
                return (
                  <li key={a.id} className="flex items-baseline justify-between gap-3 border-b px-5 py-3 last:border-0">
                    <div className="min-w-0">
                      <p className="font-medium">{a.symbol}</p>
                      <p className="text-sm text-muted-foreground">
                        {quote
                          ? `${priceSourceLabel(quote.source)}, ${age(quote.date, today)}`
                          : "Kainos dar nėra"}
                      </p>
                    </div>
                    <p className="tabular-nums">{quote ? formatPrice(quote.price.toString(), quote.currency) : "–"}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle>Valiutų kursai</CardTitle></CardHeader>
          {rates.length === 0 ? (
            <Empty title="Kursų nėra">Reikalingi tik tada, kai turite turto ne {baseCurrency} valiuta.</Empty>
          ) : (
            <ul>
              {rates.map((r) => (
                <li key={r.from_currency} className="flex items-baseline justify-between gap-3 border-b px-5 py-3 last:border-0">
                  <p>1 {r.from_currency} <span className="text-sm text-muted-foreground">{priceSourceLabel(r.source)}, {age(r.rate_date, today)}</span></p>
                  <p className="tabular-nums">{formatQuantity(r.rate)} {baseCurrency}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
