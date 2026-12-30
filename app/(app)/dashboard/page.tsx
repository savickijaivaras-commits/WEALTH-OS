import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChartNoAxesCombined,
  HandCoins,
  Minus,
  Plus,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import type { ReactNode } from "react";
import { AllocationChart } from "@/components/dashboard/allocation-chart";
import { Change } from "@/components/dashboard/change";
import { ClassCharts } from "@/components/dashboard/class-charts";
import { GrowthChart } from "@/components/dashboard/growth-chart";
import { NetWorthChange, PeriodProvider, type ClassPoint, type HistoryPoint } from "@/components/dashboard/period";
import { CostsCard } from "@/components/dashboard/costs-card";
import { CoinGeckoCredit } from "@/components/dashboard/coingecko-credit";
import { PriceRefresh } from "@/components/dashboard/price-refresh";
import { StatCard } from "@/components/dashboard/stat-card";
import { ValuationWarning } from "@/components/dashboard/valuation-warning";
import { TransactionDialog } from "@/components/forms/transaction-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Empty, Warning } from "@/components/ui/notice";
import { describeTransaction } from "@/lib/data/describe";
import { accountOptions, assetOptions } from "@/lib/data/options";
import { listOtherAssetValues, listPriceHistory, listRateHistory, listSnapshots, loadPortfolio, toFinanceTransaction } from "@/lib/data/queries";
import { saveSnapshot } from "@/lib/data/snapshots";
import { addDays, daysBetween, todayIso } from "@/lib/dates";
import {
  calculateYearlyCosts,
  cashByAccount,
  classesOf,
  convertToBase,
  dec,
  listDividends,
  listMarkers,
  loansOn,
  outdatedDays,
  rebuildHistory,
  replayClasses,
  replayOtherAssets,
  trustedRates,
  sum,
  ZERO,
  type AssetType,
  type ClassKey,
  type ClassTotals,
  type PortfolioSummary,
  type TransactionType,
} from "@/lib/finance";
import { formatMoney, formatPercent } from "@/lib/format";
import { isPlatform, TRANSACTION_LABELS } from "@/lib/labels";
import { getMarketDataStatus } from "@/lib/market-data/registry";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Apžvalga" };

const STALE_AFTER_DAYS = 7;
const RECENT_COUNT = 5;

const TRANSACTION_ICONS: Record<TransactionType, LucideIcon> = {
  BUY: ChartNoAxesCombined,
  SELL: HandCoins,
  DEPOSIT: ArrowDownToLine,
  WITHDRAWAL: ArrowUpFromLine,
  DIVIDEND: Plus,
  FEE: Minus,
  ADJUSTMENT: SlidersHorizontal,
};

function Total({ children }: { children: ReactNode }) {
  return <p className="mt-0.5 mb-3.5 text-2xl font-semibold tracking-tight tabular-nums">{children}</p>;
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t py-2.5 text-[0.9375rem]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  );
}

const toClassPoints = (totals: ClassTotals, cash: { toString(): string }, loans: ReturnType<typeof loansOn>): HistoryPoint["classes"] => ({
  ...(Object.fromEntries(
    Object.entries(totals).map(([key, t]) => [key, { value: t.value.toNumber(), cost: t.cost.toNumber() }]),
  ) as Partial<Record<ClassKey, ClassPoint>>),
  CASH: { value: Number(cash), cost: null },
  ...(loans.value && { LOAN: { value: loans.value.toNumber(), cost: loans.invested.toNumber() } }),
});

const toPoint = (date: string, summary: PortfolioSummary, typeOf: ReadonlyMap<string, AssetType>): HistoryPoint => ({
  date,
  netWorth: summary.netWorth.toNumber(),
  withoutReturn: summary.netWorth.minus(summary.totalReturn).toNumber(),
  investments: summary.portfolioValue.toNumber(),
  cash: summary.cash.toNumber(),
  bitcoin: summary.valueByType.BITCOIN.toNumber(),
  pension: summary.valueByType.PENSION_FUND.toNumber(),
  classes: toClassPoints(classesOf(summary, typeOf), summary.cash, { value: summary.loans, invested: summary.loansInvested }),
});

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

  const noted = transactions.map((t) => ({ ...toFinanceTransaction(t), note: t.note }));
  // Dienos iki pirmo įrašo atkuriamos iš operacijų. Skolų praeities vertės nežinomos, todėl neįtraukiamos.
  const firstRecorded = snapshots.map((s) => s.snapshot_date).sort()[0] ?? today;
  const [priceHistory, rateHistory, otherValues] = await Promise.all([
    listPriceHistory(session, addDays(today, 1)),
    listRateHistory(session, addDays(today, 1)),
    listOtherAssetValues(session),
  ]);
  const recordedDays = snapshots.filter((s) => s.snapshot_date < today);
  // Suvedus senesnes operacijas, anksčiau įrašytos dienos perskaičiuojamos: kitaip grafike liktų netikras šuolis.
  const outdated = outdatedDays(
    recordedDays.map((s) => ({ date: s.snapshot_date, savedAt: s.updated_at })),
    transactions.map((t) => ({ tradeDate: t.trade_date, savedAt: t.updated_at })),
  );
  const typeOf = new Map(assets.map((a) => [a.id, a.type]));
  const financeAccounts = accounts.map((a) => ({ id: a.id, trackCash: a.track_cash, isPlatform: isPlatform(a) }));
  const platforms = financeAccounts.filter((a) => a.isPlatform);
  const platformIds = new Set(platforms.map((a) => a.id));
  const cashBalances = data.cashBalances.map((c) => ({ accountId: c.account_id, currency: c.currency, balance: c.balance, asOf: c.as_of }));
  const rates = new Map(data.rates.map((r) => [r.from_currency, r.rate]));
  const loanInput = { baseCurrency: currency, platforms, transactions: noted, cashBalances, rates };
  const rebuilt = rebuildHistory({
    baseCurrency: currency,
    accounts: financeAccounts,
    assets,
    transactions: noted,
    prices: priceHistory.map((p) => ({ assetId: p.asset_id, price: p.price, currency: p.currency, date: p.price_date })),
    rateHistory: trustedRates(
      rateHistory.map((r) => ({ currency: r.from_currency, rate: r.rate, date: r.rate_date, source: r.source })),
      priceHistory.map((p) => ({ date: p.price_date, source: p.source })),
    ),
    cashBalances,
    otherAssets: [],
    liabilities: [],
    end: firstRecorded,
    days: outdated,
  });
  const recalculated = new Map(rebuilt.filter((r) => r.date >= firstRecorded).map((r) => [r.date, r.summary]));

  // Dienos kopijoje saugoma tik bendra investicijų suma, todėl klasės suskaičiuojamos iš tos dienos kainų.
  const recordedClasses = replayClasses({
    baseCurrency: currency,
    assets,
    transactions: noted,
    prices: priceHistory.map((p) => ({ assetId: p.asset_id, price: p.price, currency: p.currency, date: p.price_date, source: p.source })),
    rates: rateHistory.map((r) => ({ currency: r.from_currency, rate: r.rate, date: r.rate_date })),
    dates: recordedDays.map((s) => s.snapshot_date),
  });
  const recorded: HistoryPoint[] = recordedDays.map((s, i) => {
    const fresh = recalculated.get(s.snapshot_date);
    if (fresh) {
      // Kito turto ir skolų vertės žinomos tik iš tos dienos įrašo.
      const other = Number(s.other_assets_value) - Number(s.liabilities_value);
      const point = toPoint(s.snapshot_date, fresh, typeOf);
      return { ...point, netWorth: point.netWorth + other, withoutReturn: point.withoutReturn + other };
    }
    return {
      date: s.snapshot_date,
      netWorth: Number(s.net_worth),
      withoutReturn: dec(s.net_worth).minus(dec(s.total_return)).toNumber(),
      investments: Number(s.portfolio_value),
      cash: Number(s.cash_value),
      bitcoin: s.bitcoin_value === null ? null : Number(s.bitcoin_value),
      pension: s.pension_value === null ? null : Number(s.pension_value),
      classes: toClassPoints(recordedClasses[i]!, s.cash_value, loansOn(loanInput, s.snapshot_date)),
    };
  });
  const basePoints: HistoryPoint[] = [
    ...rebuilt.filter((r) => r.date < firstRecorded).map((r) => ({ ...toPoint(r.date, r.summary, typeOf), isRebuilt: true })),
    ...recorded,
    ...(summary.isComplete ? [toPoint(today, summary, typeOf)] : []),
  ];
  // Kitas turtas įtraukiamas nuo pirkimo, o ne nuo suvedimo dienos: kitaip suvedimas grafike atrodytų kaip pelnas.
  const recordedOther = new Map(recordedDays.map((s) => [s.snapshot_date, Number(s.other_assets_value)]));
  const others = replayOtherAssets({
    baseCurrency: currency,
    assets: data.otherAssets,
    valuations: otherValues,
    rates: rateHistory.map((r) => ({ currency: r.from_currency, rate: r.rate, date: r.rate_date })),
    dates: basePoints.map((p) => p.date),
  });
  const history = basePoints.map((p, i): HistoryPoint => {
    const other = others[i];
    if (!other) return p;
    const value = other.value.toNumber();
    // Įrašytą nenulinę vertę paliekame: joje gali būti ir vėliau ištrinto turto.
    const missing = p.date < today && !recordedOther.get(p.date) ? value : 0;
    return {
      ...p,
      netWorth: p.netWorth + missing,
      withoutReturn: p.withoutReturn + missing,
      classes: { ...p.classes, OTHER: { value, cost: other.cost?.toNumber() ?? null } },
    };
  });

  const open = summary.positions.filter((p) => p.quantity.gt(0));
  const quoted = open.filter((p) => p.quote);
  const latestPriceDate = quoted.map((p) => p.quote!.date).sort().at(-1);
  const stale = quoted.filter((p) => daysBetween(p.quote!.date, today) > STALE_AFTER_DAYS).length;
  const tradePriced = quoted.filter((p) => p.quote!.source === "TRADE").length;
  // Vertinamas bendras sąskaitos likutis: brokeris neretai valiutą konvertuoja pats,
  // todėl vienos valiutos minusas, padengtas kita, nėra klaida.
  const overdrawn = accounts.filter((a) =>
    sum(
      summary.cashBalances
        .filter((c) => c.accountId === a.id)
        .map((c) => convertToBase(c.balance, c.currency, currency, rates) ?? ZERO),
    ).lt(0),
  );
  const cashPlaces = cashByAccount(summary.cashBalances.filter((c) => !platformIds.has(c.accountId)), currency, rates);
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const symbol = new Map(assets.map((a) => [a.id, a.symbol]));
  const dividends = listDividends(noted).map((d) => ({
    date: d.date, symbol: symbol.get(d.assetId) ?? "", net: d.netBase.toNumber(),
  }));
  // Aukso ir monetų pirkimai suvesti prie paties daikto, o ne kaip operacijos.
  const markers = [
    ...listMarkers(noted, assets, platformIds),
    ...data.otherAssets.flatMap((a) =>
      a.purchased_at === null || a.purchase_cost === null
        ? []
        : [{
            date: a.purchased_at,
            kind: "BUY" as const,
            name: a.name,
            amount: convertToBase(a.purchase_cost, a.currency, currency, rates)?.toNumber() ?? null,
            classKey: "OTHER" as const,
          }],
    ),
  ];
  const marketData = getMarketDataStatus();

  return (
    <div className="space-y-2.5">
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

      <PeriodProvider history={history} dividends={dividends} markers={markers} today={today} currency={currency}>
        <header className="px-2 pb-3">
          <h1 className="font-medium text-foreground/90">Grynasis turtas</h1>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
            <p data-testid="net-worth" className="text-[clamp(2.25rem,11vw,3.375rem)] leading-tight font-semibold tracking-[-0.04em] whitespace-nowrap">
              {money(summary.netWorth)}
            </p>
            <NetWorthChange />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {accounts.length > 0 && (
              <TransactionDialog
                trigger="Pridėti operaciją"
                accounts={accountOptions(accounts)}
                assets={assetOptions(assets)}
                baseCurrency={currency}
              />
            )}
            {marketData.enabled ? (
              <PriceRefresh />
            ) : (
              <Button asChild variant="outline"><Link href="/prices">Atnaujinti kainas</Link></Button>
            )}
          </div>
        </header>

        <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          <StatCard label="Investicijų vertė" value={money(summary.portfolioValue)} metric="investments" />
          <StatCard label="Pinigų likučiai" value={money(summary.cash)} metric="cash" />
          <StatCard label="Bitcoin" value={money(summary.valueByType.BITCOIN)} metric="bitcoin" />
          <StatCard label="Pensijų fondai" value={money(summary.valueByType.PENSION_FUND)} metric="pension" />
        </div>

        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <Card className="min-w-0 p-4 sm:p-5">
            <CardTitle className="mb-2">Turto augimas</CardTitle>
            <GrowthChart />
          </Card>
          <Card className="flex min-w-0 flex-col p-4 sm:p-5">
            <CardTitle className="mb-1">Turto paskirstymas</CardTitle>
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
              <p className="text-sm">Nėra įvertinto turto.</p>
            )}
          </Card>
        </div>

        <ClassCharts />
      </PeriodProvider>

      <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
        <Card className="min-w-0 px-4 pt-4 pb-2 sm:px-5" data-testid="total-return">
          <CardTitle>Bendras pelnas</CardTitle>
          <Total>
            <Change value={summary.totalReturn} currency={currency} />{" "}
            {summary.totalReturnPercent && (
              <span className="block text-sm font-normal tracking-normal text-muted-foreground">
                {formatPercent(summary.totalReturnPercent.toString(), { sign: true })} nuo pirkimų sumos
              </span>
            )}
          </Total>
          <dl>
            <Row label="Investuotas kapitalas">{money(summary.investedCapital)}</Row>
            <Row label="Nerealizuotas pelnas"><Change value={summary.unrealizedPnL} currency={currency} /></Row>
            <Row label="Realizuotas pelnas"><Change value={summary.realizedPnL} currency={currency} /></Row>
            <Row label={<Link href="/dividends" className="underline underline-offset-4">Dividendai po mokesčių</Link>}><Change value={summary.dividends} currency={currency} /></Row>
            <Row label="Palūkanos ir premijos"><Change value={summary.otherIncome} currency={currency} /></Row>
            <Row label="Atskiri mokesčiai"><Change value={summary.fees.negated()} currency={currency} /></Row>
          </dl>
        </Card>

        <Card className="min-w-0 px-4 pt-4 pb-2 sm:px-5">
          <CardTitle>Grynojo turto sudėtis</CardTitle>
          <Total>{money(summary.netWorth)}</Total>
          <dl>
            <Row label="Investicijos">{money(summary.portfolioValue)}</Row>
            <Row label="Pinigų likučiai"><Change value={summary.cash} currency={currency} /></Row>
            {cashPlaces.map((c) => (
              <div key={c.accountId} className="flex items-baseline justify-between gap-4 pb-2 pl-4 text-sm text-muted-foreground" data-testid="cash-place">
                <dt className="min-w-0 truncate">{accountName.get(c.accountId)}</dt>
                <dd className="text-right whitespace-nowrap tabular-nums">{c.value ? money(c.value) : "Nėra kurso"}</dd>
              </div>
            ))}
            {platforms.length > 0 && (
              <Row label={<Link href="/crowdfunding" className="underline underline-offset-4">Sutelktinis financavimas</Link>}><Change value={summary.loans} currency={currency} /></Row>
            )}
            <Row label="Auksas-Numizmatika"><Change value={summary.otherAssets} currency={currency} /></Row>
            <Row label="Įsipareigojimai"><Change value={summary.liabilities.negated()} currency={currency} /></Row>
            <Row label="Grynosios įmokos (ne pelnas)">{money(summary.netContributions)}</Row>
          </dl>
        </Card>

        <Card className="min-w-0 px-4 pt-4 pb-2 sm:px-5 md:col-span-2 xl:col-span-1">
          <CardTitle className="mb-3">Naujausios operacijos</CardTitle>
          {transactions.length === 0 && <p className="pb-3 text-sm">Operacijų dar nėra.</p>}
          <ul>
            {transactions.slice(0, RECENT_COUNT).map((t) => {
              const Icon = TRANSACTION_ICONS[t.type];
              return (
                <li key={t.id} className="flex items-center gap-3 border-t py-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1 leading-snug">
                    <p className="text-[0.9375rem] font-semibold">{TRANSACTION_LABELS[t.type]}</p>
                    <p className="truncate text-[0.8125rem] text-muted-foreground">
                      {(t.asset_id && symbol.get(t.asset_id)) ?? accountName.get(t.account_id)}, {t.trade_date}
                    </p>
                  </div>
                  <p className="text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums">{describeTransaction(t).main}</p>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <CostsCard
        years={calculateYearlyCosts(noted)}
        currency={currency}
      />

      <Card className="p-4 sm:px-5" data-testid="price-status">
        <CardTitle>Kainų duomenys</CardTitle>
        <p className="mt-1 text-[0.9375rem]">{marketData.message}</p>
        <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">
          <Row label="Naujausia kaina">{latestPriceDate ?? "Nėra"}</Row>
          <Row label={`Senesnės nei ${STALE_AFTER_DAYS} d.`}>{stale} iš {open.length}</Row>
          <Row label="Vertinama sandorio kaina">{tradePriced} iš {open.length}</Row>
          <Row label="Be kainos">{open.length - quoted.length} iš {open.length}</Row>
        </dl>
        {marketData.enabled && <CoinGeckoCredit />}
      </Card>
    </div>
  );
}
