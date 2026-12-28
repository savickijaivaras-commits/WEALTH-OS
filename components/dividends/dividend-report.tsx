import type { ReactNode } from "react";
import { Change } from "@/components/dashboard/change";
import { Card, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/notice";
import { addMonths } from "@/lib/dates";
import {
  calculateDividendPositions,
  calculateDividendYears,
  explainIncomeChange,
  listDividends,
  listTaxCorrections,
  sum,
  ZERO,
  type Decimal,
  type FinanceTransaction,
  type PositionView,
  type Rates,
} from "@/lib/finance";
import { formatMoney, formatPercent, formatPrice, formatQuantity } from "@/lib/format";
import { IncomeChart } from "./income-chart";
import { RateChart } from "./rate-chart";

const FREQUENCY: Record<number, string> = { 1: "kas metus", 2: "kas pusmetį", 4: "kas ketvirtį", 12: "kas mėnesį" };
const UPCOMING_COUNT = 8;

const head = "py-2.5 pl-4 text-right font-normal whitespace-nowrap";
const cell = "py-2.5 pl-4 text-right whitespace-nowrap tabular-nums";
const percent = (value: Decimal | null, sign = false) => (value ? formatPercent(value.toDecimalPlaces(1).toString(), { sign }) : "–");

function Stat({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <Card className="min-w-0 p-4 sm:px-5">
      <h2 className="text-[0.9375rem] font-medium text-muted-foreground">{label}</h2>
      <p className="mt-1 text-[clamp(1.25rem,5.5vw,1.75rem)] font-semibold tracking-tight whitespace-nowrap">{value}</p>
      <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">{children}</div>
    </Card>
  );
}

export function DividendReport({
  transactions,
  positions,
  assets,
  rates,
  currency,
  today,
}: {
  transactions: readonly (FinanceTransaction & { note: string | null })[];
  positions: readonly PositionView[];
  assets: readonly { id: string; symbol: string; name: string }[];
  rates: Rates;
  currency: string;
  today: string;
}) {
  const payments = listDividends(transactions);
  if (payments.length === 0) {
    return (
      <Card>
        <Empty title="Dividendų dar nėra">Importuokite brokerio ataskaitą arba įveskite dividendų operaciją.</Empty>
      </Card>
    );
  }

  const assetOf = new Map(assets.map((a) => [a.id, a]));
  const symbol = (id: string) => assetOf.get(id)?.symbol ?? "?";
  const money = (value: Decimal | null, digits = 2) => (value ? formatMoney(value.toDecimalPlaces(digits).toString(), currency, { digits }) : "–");

  const corrections = listTaxCorrections(transactions);
  const years = calculateDividendYears(payments, corrections);
  const change = explainIncomeChange(payments, today);
  const held = positions.filter((p) => p.quantity.gt(0));
  const payers = calculateDividendPositions({
    payments,
    corrections,
    positions: held.map((p) => ({ ...p, symbol: symbol(p.assetId) })),
    baseCurrency: currency,
    rates,
    today,
  });

  const forwardGross = sum(payers.map((p) => p.forwardGross ?? ZERO));
  const forwardNet = sum(payers.map((p) => p.forwardNet ?? ZERO));
  const viewOf = new Map(held.map((p) => [p.assetId, p]));
  const cost = sum(held.map((p) => p.costBasis));
  const payerCost = sum(payers.map((p) => viewOf.get(p.assetId)!.costBasis));
  const isValued = held.every((p) => p.marketValue);
  const value = sum(held.map((p) => p.marketValue ?? ZERO));
  const ratio = (base: Decimal) => (base.gt(0) ? forwardGross.div(base).times(100) : null);
  const expected = payers.flatMap((p) => p.expected).sort((a, b) => a.date.localeCompare(b.date));
  const largest = payers[0];
  const shareOf = (p: (typeof payers)[number]) =>
    p.forwardGross && forwardGross.gt(0) ? p.forwardGross.div(forwardGross).times(100) : null;

  const rateText = (p: (typeof payers)[number]) => {
    if (p.isVariable) return "Dydis kinta";
    if (!p.rateGrowth) return "Per trumpa istorija";
    return p.rateGrowth.isZero() ? "Per metus nepakito" : `Per metus ${percent(p.rateGrowth, true)}`;
  };
  const reasons = [
    { label: "Daugiau ar mažiau akcijų, naujos ir parduotos pozicijos", value: change.shares },
    { label: "Įmonės pakeitė dividendą už akciją", value: change.rate },
    { label: "Valiutos kursas", value: change.currency },
  ];

  return (
    <div className="space-y-2.5">
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Gauta per 12 mėn. (į rankas)" value={money(change.currentNet)}>
          <p>Prieš mokesčius {money(change.current)}</p>
          <p>{change.percent ? `${percent(change.percent, true)}, palyginti su ankstesniais 12 mėn.` : "Ankstesnių 12 mėn. duomenų nėra"}</p>
        </Stat>
        <Stat label="12 mėn. prognozė (į rankas)" value={money(forwardNet)}>
          <p>Apie {money(forwardNet.div(12), 0)} per mėnesį</p>
          <p>Prieš mokesčius {money(forwardGross)}</p>
        </Stat>
        <Stat label="Yield on cost" value={percent(ratio(payerCost))}>
          <p>Tik dividendus mokančios pozicijos</p>
          <p>Visam portfeliui {percent(ratio(cost))}</p>
        </Stat>
        <Stat label="Dabartinis pajamingumas" value={isValued ? percent(ratio(value)) : "–"}>
          <p>Prognozė, padalyta iš visų investicijų vertės</p>
          {largest && <p>Daugiausia duoda {symbol(largest.assetId)}: {percent(shareOf(largest))} pajamų</p>}
        </Stat>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <CardTitle className="mb-3">Gauti dividendai</CardTitle>
        <IncomeChart
          currency={currency}
          from={payments[0]!.date}
          to={today}
          items={payments.map((p) => ({ date: p.date, symbol: symbol(p.assetId), net: p.netBase.toNumber(), tax: p.taxBase.toNumber() }))}
        />
      </Card>

      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card className="min-w-0 p-4 sm:px-5">
          <CardTitle>Pagal metus</CardTitle>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-[0.9375rem]">
              <thead className="text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2.5 text-left font-normal">Metai</th>
                  <th scope="col" className={head}>Į rankas</th>
                  <th scope="col" className={head}>Prieš mokesčius</th>
                  <th scope="col" className={head}>Pokytis</th>
                  <th scope="col" className={head}>Išskaityta</th>
                  <th scope="col" className={head}>Grąžinta</th>
                </tr>
              </thead>
              <tbody>
                {years.map((y) => (
                  <tr key={y.year} className="border-t">
                    <th scope="row" className="py-2.5 text-left font-semibold">{y.year}</th>
                    <td className={`${cell} font-semibold`}>{money(y.net)}</td>
                    <td className={cell}>{money(y.gross)}</td>
                    <td className={cell}>{percent(y.growth, true)}</td>
                    <td className={cell}>{money(y.withheld)}</td>
                    <td className={cell}>{money(y.corrected)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Pirmoji išmoka – {payments[0]!.date}. {today.slice(0, 4)} m. skaičiuojami iki {today}. Grąžinta – už ankstesnes
            išmokas brokerio perskaičiuotas mokestis.
          </p>
        </Card>

        <Card className="min-w-0 p-4 sm:px-5">
          <CardTitle>Kodėl pasikeitė pajamos</CardTitle>
          <p className="mt-0.5 text-2xl font-semibold tracking-tight">
            <Change value={change.current.minus(change.previous)} currency={currency} />
          </p>
          <p className="mb-2 text-sm text-muted-foreground">
            Paskutiniai 12 mėn. ({money(change.current)}), palyginti su ankstesniais ({money(change.previous)}), prieš mokesčius
          </p>
          <dl>
            {reasons.map((r) => (
              <div key={r.label} className="flex items-baseline justify-between gap-4 border-t py-2.5 text-[0.9375rem]">
                <dt className="text-muted-foreground">{r.label}</dt>
                <dd className="text-right whitespace-nowrap"><Change value={r.value} currency={currency} /></dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      {payers.length > 0 && (
        <>
          <Card className="min-w-0 p-4 sm:px-5">
            <CardTitle>Turimos pozicijos</CardTitle>
            <div className="mt-2 hidden overflow-x-auto md:block">
              <table className="w-full text-[0.9375rem]">
                <thead className="text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2.5 text-left font-normal">Turtas</th>
                    <th scope="col" className={head}>Per metus už akciją</th>
                    <th scope="col" className={head}>Yield on cost</th>
                    <th scope="col" className={head}>Dabartinis</th>
                    <th scope="col" className={head}>Prognozė per metus</th>
                    <th scope="col" className={head}>Dalis pajamų</th>
                    <th scope="col" className={head}>Jau gauta</th>
                  </tr>
                </thead>
                <tbody>
                  {payers.map((p) => (
                    <tr key={p.assetId} className="border-t">
                      <th scope="row" className="py-2.5 text-left font-normal">
                        <span className="font-semibold">{symbol(p.assetId)}</span>
                        <span className="block text-sm text-muted-foreground">
                          {formatQuantity(viewOf.get(p.assetId)!.quantity.toString())} vnt.{p.perYear ? `, ${FREQUENCY[p.perYear]}` : ""}
                        </span>
                      </th>
                      <td className={cell}>{formatPrice(p.annualPerShare.toDecimalPlaces(4).toString(), p.currency)}</td>
                      <td className={`${cell} font-semibold`}>{percent(p.yieldOnCost)}</td>
                      <td className={cell}>{percent(p.currentYield)}</td>
                      <td className={cell}>{money(p.forwardGross)}</td>
                      <td className={cell}>{percent(shareOf(p))}</td>
                      <td className={cell}>{money(p.receivedNet)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-1 md:hidden">
              {payers.map((p) => (
                <li key={p.assetId} className="border-t py-3 first:border-t-0">
                  <p className="flex items-baseline justify-between gap-3">
                    <span>
                      <span className="font-semibold">{symbol(p.assetId)}</span>{" "}
                      <span className="text-sm text-muted-foreground">{p.perYear ? FREQUENCY[p.perYear] : ""}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{money(p.forwardGross)}</span>
                  </p>
                  <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums">
                    {[
                      ["Yield on cost", percent(p.yieldOnCost)],
                      ["Dabartinis", percent(p.currentYield)],
                      ["Už akciją", formatPrice(p.annualPerShare.toDecimalPlaces(4).toString(), p.currency)],
                      ["Dalis pajamų", percent(shareOf(p))],
                      ["Jau gauta", money(p.receivedNet)],
                    ].map(([label, text]) => (
                      <div key={label} className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd>{text}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted-foreground">
              Yield on cost – metinė prognozė, padalyta iš jūsų savikainos eurais su komisiniais. Dabartinis – iš šiandienos vertės.
              Prognozė ir abu rodikliai – prieš mokesčius, jau gauta – į rankas.
            </p>
          </Card>

          <Card className="min-w-0 p-4 sm:px-5">
            <CardTitle>Ar dividendai kyla (už vieną akciją)</CardTitle>
            <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
              {payers.filter((p) => p.rates.length > 0).map((p) => {
                const [first, last] = [p.rates[0]!, p.rates.at(-1)!];
                return (
                  <div key={p.assetId} className="min-w-0 border-t pt-3">
                    <p className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">{symbol(p.assetId)}</span>
                      <span className="text-sm font-semibold">{rateText(p)}</span>
                    </p>
                    <RateChart until={today} symbol={symbol(p.assetId)} currency={p.currency} rates={p.rates.map((r) => ({ date: r.date, rate: r.perShare.toNumber() }))} />
                    <p className="flex justify-between gap-3 text-sm text-muted-foreground tabular-nums">
                      <span>{first.date.slice(0, 7)}: {formatPrice(first.perShare.toString(), p.currency)}</span>
                      <span>{last.date.slice(0, 7)}: {formatPrice(last.perShare.toString(), p.currency)}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {p.raises + p.cuts === 0 ? "Nekeistas nuo pirmos jūsų išmokos" : `Padidintas ${p.raises} k., sumažintas ${p.cuts} k.`}
                    </p>
                  </div>
                );
              })}
            </div>
          </Card>

          {expected.length > 0 && (
            <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <Card className="min-w-0 p-4 sm:p-5">
                <CardTitle className="mb-3">Kitų 12 mėnesių prognozė</CardTitle>
                <IncomeChart
                  isForecast
                  currency={currency}
                  from={today}
                  to={expected.at(-1)!.date > addMonths(today, 11) ? expected.at(-1)!.date : addMonths(today, 11)}
                  items={expected.map((e) => ({
                    date: e.date,
                    symbol: symbol(e.assetId),
                    net: e.netBase.toNumber(),
                    tax: e.grossBase.minus(e.netBase).toNumber(),
                  }))}
                />
                <p className="mt-2 text-sm text-muted-foreground">
                  Tai prognozė, ne įmonių paskelbtos išmokos: naujausias dividendas, dabartinis akcijų kiekis ir kursas. Jei dydis
                  kinta, imamas 12 mėn. vidurkis.
                </p>
              </Card>
              <Card className="min-w-0 p-4 sm:px-5">
                <CardTitle className="mb-2">Artimiausios išmokos (prognozė)</CardTitle>
                <ul>
                  {expected.slice(0, UPCOMING_COUNT).map((e) => (
                    <li key={`${e.assetId}|${e.date}`} className="flex items-baseline justify-between gap-3 border-t py-2.5 text-[0.9375rem]">
                      <span>
                        <span className="font-semibold">{symbol(e.assetId)}</span>{" "}
                        <span className="text-sm text-muted-foreground">{e.date === today ? "laukiama" : `apie ${e.date}`}</span>
                      </span>
                      <span className="tabular-nums">{money(e.netBase)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          )}
        </>
      )}

      <Card className="min-w-0 p-4 sm:px-5">
        <details>
          <summary className="py-1 text-[0.9375rem] font-medium text-muted-foreground underline underline-offset-4">
            Visos išmokos ({payments.length})
          </summary>
          <div className="mt-2 max-h-[32rem] overflow-auto">
            <table className="w-full text-[0.9375rem]">
              <thead className="text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2.5 text-left font-normal">Data</th>
                  <th scope="col" className="py-2.5 pl-4 text-left font-normal">Turtas</th>
                  <th scope="col" className={head}>Už akciją</th>
                  <th scope="col" className={head}>Prieš mokesčius</th>
                  <th scope="col" className={head}>Mokestis</th>
                  <th scope="col" className={head}>Į rankas</th>
                </tr>
              </thead>
              <tbody>
                {payments.toReversed().map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-2.5 whitespace-nowrap tabular-nums">{p.date}</td>
                    <td className="py-2.5 pl-4 font-semibold">{symbol(p.assetId)}</td>
                    <td className={cell}>{p.perShare ? formatPrice(p.perShare.toDecimalPlaces(6).toString(), p.currency) : "–"}</td>
                    <td className={cell}>{formatMoney(p.gross.toString(), p.currency)}</td>
                    <td className={cell}>{formatMoney(p.tax.toString(), p.currency)}</td>
                    <td className={cell}>{money(p.netBase)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>

      <p className="px-2 text-sm text-muted-foreground">
        Mokestis – tik tas, kurį išskaitė brokeris. Lietuvos GPM čia neskaičiuojamas. Prognozė remiasi jūsų gautomis išmokomis ir nėra garantuota.
      </p>
    </div>
  );
}
