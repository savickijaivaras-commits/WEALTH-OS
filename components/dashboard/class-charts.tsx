"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import type { ClassKey, OperationMarker } from "@/lib/finance";
import { formatAxis, formatMoney, formatPercent } from "@/lib/format";
import { ALLOCATION_COLORS, ALLOCATION_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { MarkerDetails, MarkerLayer, MarkerLegend, useMarkers } from "./operation-markers";
import { PeriodPicker, usePeriod, type ClassPoint, type HistoryPoint } from "./period";

const CLASS_KEYS = ["STOCK", "ETF", "BITCOIN", "CRYPTO", "PENSION_FUND", "LOAN", "OTHER", "CASH"] as const satisfies readonly ClassKey[];

const SERIES = {
  value: { label: "Vertė", color: "var(--series-main)" },
  cost: { label: "Investuota", color: "var(--series-reference)" },
} as const;

type DatedPoint = ClassPoint & { date: string; time: number };

const isEmptyPoint = (p: ClassPoint) => p.value === 0 && !p.cost;

/** Klasės eilutė be laikotarpio pradžios, kai šio turto dar nebuvo. */
function pointsOf(history: readonly HistoryPoint[], key: ClassKey): DatedPoint[] {
  const known = history.flatMap((p) => {
    const point = p.classes[key];
    return point ? [{ ...point, date: p.date, time: Date.parse(`${p.date}T00:00:00Z`) }] : [];
  });
  const start = known.findIndex((p) => !isEmptyPoint(p));
  return start === -1 ? [] : known.slice(start);
}

function Legend({ point, currency }: { point: ClassPoint; currency: string }) {
  const entries = [
    { ...SERIES.value, amount: point.value },
    ...(point.cost === null ? [] : [{ ...SERIES.cost, amount: point.cost }]),
  ];
  return entries.map((e) => (
    <span key={e.label} className="flex items-center gap-2 text-muted-foreground">
      <span aria-hidden className="h-[3px] w-3.5 rounded-full" style={{ background: e.color }} />
      {e.label}
      <strong className="font-semibold text-foreground tabular-nums">{formatMoney(e.amount, currency, { digits: 0 })}</strong>
    </span>
  ));
}

function ClassCard({ classKey, points, markers, currency }: {
  classKey: ClassKey;
  points: DatedPoint[];
  markers: OperationMarker[];
  currency: string;
}) {
  const operations = useMarkers(markers);
  const label = ALLOCATION_LABELS[classKey];
  const [first, last] = [points[0]!, points.at(-1)!];
  const profit = last.cost === null ? null : last.value - last.cost;
  const axisTick = { fill: "var(--muted-foreground)", fontSize: 12 };

  return (
    <Card className="flex min-w-0 flex-col p-4 sm:p-5" data-testid={`class-${classKey}`}>
      <h3 className="flex items-center gap-2 text-[0.9375rem] font-medium text-muted-foreground">
        <span aria-hidden className="size-2.5 rounded-full ring-1 ring-white/30" style={{ background: ALLOCATION_COLORS[classKey] }} />
        {label}
      </h3>
      <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{formatMoney(last.value, currency)}</p>
      {last.cost !== null && profit !== null && (
        <>
          {last.cost > 0 && (
            <p className="text-sm text-muted-foreground tabular-nums">
              <span className={cn("font-semibold", profit <= -0.005 ? "text-destructive" : "text-foreground")}>
                {formatMoney(profit, currency, { sign: true })} ({formatPercent((profit / last.cost) * 100, { sign: true })})
              </span>{" "}
              {classKey === "LOAN" ? "palūkanos po mokesčių" : "nerealizuotas pelnas"}
            </p>
          )}
          <div className="mt-3 mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <Legend point={last} currency={currency} />
          </div>
        </>
      )}
      {points.length > 1 && <MarkerLegend state={operations} className="mb-1 -ml-2.5" />}
      {points.length > 1 ? (
        <div
          className="mt-auto h-44"
          role="img"
          aria-label={`${label}: vertės kitimas nuo ${first.date} iki ${last.date}`}
          onPointerDownCapture={() => operations.setActive(null)}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="time"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tickFormatter={(time: number) => new Date(time).toISOString().slice(2, 10)}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                minTickGap={40}
                tickMargin={10}
                height={32}
                padding={{ left: 10, right: 10 }}
              />
              <YAxis
                orientation="right"
                domain={["auto", "auto"]}
                width={56}
                tickCount={4}
                tickFormatter={formatAxis}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ stroke: "var(--foreground)", strokeWidth: 1 }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as DatedPoint | undefined;
                  if (operations.active) return <MarkerDetails cluster={operations.active} currency={currency} />;
                  if (!active || !point) return null;
                  return (
                    <div className="space-y-1 rounded-md border bg-popover px-3 py-2 text-sm">
                      <p className="text-muted-foreground">{point.date}</p>
                      <Legend point={point} currency={currency} />
                    </div>
                  );
                }}
              />
              {(["cost", "value"] as const).map((key) => (
                <Line
                  key={key}
                  dataKey={key}
                  type="linear"
                  stroke={SERIES[key].color}
                  strokeWidth={2}
                  dot={points.length <= 12 ? { r: 3, fill: SERIES[key].color, strokeWidth: 0 } : false}
                  activeDot={{ r: 5, stroke: "var(--background)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ))}
              <MarkerLayer state={operations} line={points} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-auto grid h-44 place-items-center rounded-lg bg-muted px-6 text-center text-sm">
          Šiuo laikotarpiu yra tik vienas įrašas.
        </p>
      )}
    </Card>
  );
}

/** Atskiras grafikas kiekvienai turėtai turto klasei. Skalės skiriasi, todėl grafikai lyginami pagal formą, ne aukštį. */
export function ClassCharts() {
  const { points, markers, currency } = usePeriod();
  const classes = CLASS_KEYS.map((key) => ({ key, points: pointsOf(points, key) }))
    .filter((c) => c.points.length > 0)
    .sort((a, b) => b.points.at(-1)!.value - a.points.at(-1)!.value);
  if (classes.length === 0) return null;

  return (
    <section aria-labelledby="class-charts" className="space-y-2.5 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-2">
        <h2 id="class-charts" className="font-medium text-foreground/90">Turto klasės</h2>
        <PeriodPicker label="Turto klasių laikotarpis" className="w-full sm:w-96" />
      </div>
      <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
        {classes.map((c) => <ClassCard key={c.key} classKey={c.key} points={c.points} markers={markers.filter((m) => m.classKey === c.key)} currency={currency} />)}
      </div>
      <details className="px-2 text-sm">
        <summary className="inline-block py-1 text-muted-foreground underline underline-offset-4">Rodyti klasių lentelę</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                <th className="text-left font-normal">Data</th>
                {classes.map((c) => <th key={c.key} className="pl-3 text-right font-normal">{ALLOCATION_LABELS[c.key]}</th>)}
              </tr>
            </thead>
            <tbody>
              {points.toReversed().map((p) => (
                <tr key={p.date} className="border-t">
                  <td className="py-1.5 whitespace-nowrap">{p.date}</td>
                  {classes.map((c) => {
                    const point = p.classes[c.key];
                    return (
                      <td key={c.key} className="py-1.5 pl-3 text-right whitespace-nowrap">
                        {point ? formatMoney(point.value, currency) : "–"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
