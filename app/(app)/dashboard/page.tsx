import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import type { ReactNode } from "react";
import { AllocationChart } from "@/components/dashboard/allocation-chart";
import { Change } from "@/components/dashboard/change";
import { GrowthChart } from "@/components/dashboard/growth-chart";
import { ValuationWarning } from "@/components/dashboard/valuation-warning";
import { TransactionDialog } from "@/components/forms/transaction-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Warning } from "@/components/ui/notice";
import { accountOptions, assetOptions } from "@/lib/data/options";
import { listSnapshots, loadPortfolio } from "@/lib/data/queries";
import { saveSnapshot } from "@/lib/data/snapshots";
import { daysBetween, todayIso } from "@/lib/dates";
import { convertToBase, sum, ZERO } from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { getMarketDataStatus } from "@/lib/market-data/registry";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Apžvalga" };

const STALE_AFTER_DAYS = 7;

function Stat({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5" data-testid={`stat-${label}`}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-lg font-semibold tracking-tight tabular-nums sm:text-2xl">{value}</p>
      {detail && <div className="mt-1 text-xs text-muted-foreground">{detail}</div>}
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2.5 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  );
}

export default async function DashboardPage() {
  const session = await requireSession();
  const [data, snapshots] = await Promise.all([loadPortfolio(session), listSnapshots(session)]);
  const { summary, accounts, assets, transactions } = data;
  const currency = session.workspace.baseCurrency;
  const today = todayIso();
  const money = (value: { toString(): string }) => formatMoney(value.toString(), currency);

  const isEmpty =
    transactions.length === 0 &&
    data.cashBalances.length === 0 &&
    data.otherAssets.length === 0 &&
    data.liabilities.length === 0;

  if (isEmpty) {
    return (
      <Card>
        <Empty title="Pradėkite nuo savo duomenų">
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-left">
            <li><Link className="underline underline-offset-4" href="/accounts">Pridėkite sąskaitą</Link>, pvz., brokerio ar banko.</li>
            <li><Link className="underline underline-offset-4" href="/investments">Pridėkite turtą</Link>: akcijas, ETF, Bitcoin ar pensijų fondą.</li>
            <li>
              <Link className="underline underline-offset-4" href="/transactions">Įveskite operacijas</Link> arba{" "}
              <Link className="underline underline-offset-4" href="/import">importuokite CSV failą</Link>.
            </li>
          </ol>
        </Empty>
      </Card>
    );
  }

  after(() => saveSnapshot(session, summary, today));

  const points = snapshots
    .filter((s) => s.snapshot_date < today)
    .map((s) => ({ date: s.snapshot_date, value: Number(s.net_worth) }));
  if (summary.isComplete) points.push({ date: today, value: summary.netWorth.toNumber() });

  const open = summary.positions.filter((p) => p.quantity.gt(0));
  const quoted = open.filter((p) => p.quote);
  const latestPriceDate = quoted.map((p) => p.quote!.date).sort().at(-1);
  const stale = quoted.filter((p) => daysBetween(p.quote!.date, today) > STALE_AFTER_DAYS).length;
  const tradePriced = quoted.filter((p) => p.quote!.source === "TRADE").length;
  // Vertinamas bendras sąskaitos likutis: brokeris neretai valiutą konvertuoja pats,
  // todėl vienos valiutos minusas, padengtas kita, nėra klaida.
  const rates = new Map(data.rates.map((r) => [r.from_currency, r.rate]));
  const overdrawn = accounts.filter((a) =>
    sum(
      summary.cashBalances
        .filter((c) => c.accountId === a.id)
        .map((c) => convertToBase(c.balance, c.currency, currency, rates) ?? ZERO),
    ).lt(0),
  );
  const marketData = getMarketDataStatus();

  return (
    <div className="space-y-4">
      <ValuationWarning summary={summary} assets={assets} />
      {overdrawn.length > 0 && (
        <Warning>
          <p className="font-medium">
            Neigiamas pinigų likutis: {overdrawn.map((a) => a.name).join(", ")}
          </p>
          <p>
            Greičiausiai neįvestos įmokos. Įveskite jas arba{" "}
            <Link href="/accounts" className="underline underline-offset-4">patikslinkite sąskaitos likutį</Link>.
          </p>
        </Warning>
      )}

      <Card>
        <CardContent className="space-y-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-sm text-muted-foreground">Grynasis turtas</h1>
              <p data-testid="net-worth" className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">
                {money(summary.netWorth)}
              </p>
            </div>
            {accounts.length > 0 && (
              <TransactionDialog
                trigger="Operacija"
                accounts={accountOptions(accounts)}
                assets={assetOptions(assets)}
                baseCurrency={currency}
              />
            )}
          </div>
          <GrowthChart points={points} today={today} currency={currency} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <Stat label="Investicijų vertė" value={money(summary.portfolioValue)} />
        <Stat label="Investuotas kapitalas" value={money(summary.investedCapital)} detail="Turimų pozicijų savikaina" />
        <Stat
          label="Bendras pelnas"
          value={<Change value={summary.totalReturn} currency={currency} />}
          detail="Realizuotas, nerealizuotas ir dividendai"
        />
        <Stat label="Pinigai" value={money(summary.cash)} />
        <Stat label="Bitcoin" value={money(summary.valueByType.BITCOIN)} />
        <Stat label="Pensijų fondai" value={money(summary.valueByType.PENSION_FUND)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="self-start">
          <CardHeader><CardTitle>Turto paskirstymas</CardTitle></CardHeader>
          <CardContent>
            {summary.allocation.length > 0 ? (
              <AllocationChart
                currency={currency}
                slices={summary.allocation.map((s) => ({
                  key: s.key,
                  value: s.value.toNumber(),
                  percent: s.percent.toNumber(),
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Nėra įvertinto turto.</p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Pelno sudėtis</CardTitle></CardHeader>
            <CardContent className="py-3">
              <dl>
                <Row label="Nerealizuotas pelnas"><Change value={summary.unrealizedPnL} currency={currency} /></Row>
                <Row label="Realizuotas pelnas"><Change value={summary.realizedPnL} currency={currency} /></Row>
                <Row label="Dividendai po mokesčių"><Change value={summary.dividends} currency={currency} /></Row>
                <Row label="Atskiri mokesčiai"><Change value={summary.fees.negated()} currency={currency} /></Row>
                <Row label="Iš viso, nuo pirkimų sumos">
                  <Change value={summary.totalReturn} percent={summary.totalReturnPercent} currency={currency} className="font-medium" />
                </Row>
                <Row label="Grynosios įmokos (ne pelnas)">{money(summary.netContributions)}</Row>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kainų duomenys</CardTitle>
              <Button asChild variant="outline" size="sm"><Link href="/prices">Atnaujinti kainas</Link></Button>
            </CardHeader>
            <CardContent className="pt-3">
              <p className="text-sm text-muted-foreground">{marketData.message}</p>
              <dl className="mt-2">
                <Row label="Naujausia kaina">{latestPriceDate ?? "Nėra"}</Row>
                <Row label={`Senesnės nei ${STALE_AFTER_DAYS} d.`}>{stale} iš {open.length}</Row>
                <Row label="Vertinama sandorio kaina">{tradePriced} iš {open.length}</Row>
                <Row label="Be kainos">{open.length - quoted.length} iš {open.length}</Row>
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
