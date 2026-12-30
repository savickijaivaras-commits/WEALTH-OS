"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DividendStrip } from "./dividend-strip";
import { MarkerDetails, MarkerLayer, MarkerLegend, useMarkers } from "./operation-markers";
import { formatAxis, formatMoney } from "@/lib/format";
import { PeriodPicker, usePeriod, type HistoryPoint } from "./period";

const SERIES = [
  { key: "netWorth", label: "Grynasis turtas", color: "var(--series-main)" },
  { key: "withoutReturn", label: "Be investicijų rezultato", color: "var(--series-reference)" },
] as const;

const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toIso = (time: number) => new Date(time).toISOString().slice(0, 10);

function Values({ point, currency }: { point: HistoryPoint; currency: string }) {
  return SERIES.map((s) => (
    <span key={s.key} className="flex items-center gap-2 text-muted-foreground">
      <span aria-hidden className="h-[3px] w-3.5 rounded-full" style={{ background: s.color }} />
      {s.label}
      <strong className="font-semibold text-foreground tabular-nums">
        {formatMoney(point[s.key], currency, { digits: 0 })}
      </strong>
    </span>
  ));
}

export function GrowthChart() {
  const { points, dividends, markers, total, currency } = usePeriod();
  // Dividendai ateina beveik kas mėnesį ir turi savo stulpelius po grafiku, todėl iš pradžių paslėpti.
  const operations = useMarkers(markers.filter((m) => m.classKey !== "CASH"), ["DIVIDEND", "INTEREST"]);
  const [first, last] = [points[0], points.at(-1)];
  const rebuiltUntil = points.findLast((p) => p.isRebuilt)?.date;
  const axisTick = { fill: "var(--muted-foreground)", fontSize: 12 };

  return (
    <div>
      {first && last && points.length > 1 ? (
        <>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <Values point={last} currency={currency} />
          </div>
          <MarkerLegend state={operations} className="mt-1 -ml-2.5" />
          <div
            className="mt-4 h-56 sm:h-64 xl:h-80"
            role="img"
            aria-label={`Grynasis turtas ir jo vertė be investicijų rezultato nuo ${first.date} iki ${last.date}`}
            onPointerDownCapture={() => operations.setActive(null)}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={points.map((p) => ({ ...p, time: toTime(p.date) }))}
                margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(time: number) => toIso(time).slice(2)}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={40}
                  tickMargin={12}
                  height={36}
                  padding={{ left: 10, right: 10 }}
                />
                <YAxis
                  orientation="right"
                  domain={["auto", "auto"]}
                  width={56}
                  tickFormatter={formatAxis}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ stroke: "var(--foreground)", strokeWidth: 1 }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as HistoryPoint | undefined;
                    if (operations.active) return <MarkerDetails cluster={operations.active} currency={currency} />;
                    if (!active || !point) return null;
                    return (
                      <div className="space-y-1 rounded-md border bg-popover px-3 py-2 text-sm">
                        <p className="text-muted-foreground">{point.date}</p>
                        <Values point={point} currency={currency} />
                      </div>
                    );
                  }}
                />
                {SERIES.toReversed().map((s) => (
                  <Line
                    key={s.key}
                    dataKey={s.key}
                    type="linear"
                    stroke={s.color}
                    strokeWidth={2}
                    dot={points.length <= 12 ? { r: 3, fill: s.color, strokeWidth: 0 } : false}
                    activeDot={{ r: 5, stroke: "var(--background)", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                ))}
                <MarkerLayer state={operations} line={points.map((p) => ({ time: toTime(p.date), value: p.netWorth }))} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <DividendStrip from={first.date} to={last.date} dividends={dividends} currency={currency} />
          {rebuiltUntil && (
            <p className="mt-2 text-sm text-muted-foreground">
              Vertės iki {rebuiltUntil} atkurtos mėnesių pabaigoms iš ataskaitų. Kiekiai ir pinigai tikslūs, o kainos tarp
              ataskaitų ir sandorių dienų įvertintos, todėl tarpiniai mėnesiai apytiksliai.
            </p>
          )}
        </>
      ) : (
        <p className="grid h-40 place-items-center rounded-lg bg-muted px-6 text-center text-sm">
          {total > 1
            ? "Šiuo laikotarpiu yra tik vienas įrašas. Pasirinkite ilgesnį."
            : "Turto vertė įrašoma kasdien, kai atidarote šį puslapį. Grafikas atsiras nuo antros dienos."}
        </p>
      )}

      <PeriodPicker label="Laikotarpis" className="mt-4" />

      {points.length > 1 && (
        <details className="mt-3 text-sm">
          <summary className="inline-block py-1 text-muted-foreground underline underline-offset-4">Rodyti lentelę</summary>
          <div className="mt-2 max-h-64 overflow-y-auto">
            <table className="w-full tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="text-left font-normal">Data</th>
                  {SERIES.map((s) => <th key={s.key} className="pl-3 text-right font-normal">{s.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {points.toReversed().map((p) => (
                  <tr key={p.date} className="border-t">
                    <td className="py-1.5">{p.date}</td>
                    {SERIES.map((s) => (
                      <td key={s.key} className="py-1.5 pl-3 text-right">{formatMoney(p[s.key], currency)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
