"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { filterByPeriod, PERIODS, type Period } from "@/lib/finance/period";
import { formatAxis, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface GrowthPoint {
  date: string;
  value: number;
}

const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toIso = (time: number) => new Date(time).toISOString().slice(0, 10);

export function GrowthChart({ points, today, currency }: { points: GrowthPoint[]; today: string; currency: string }) {
  const [period, setPeriod] = useState<Period>("1Y");
  const visible = filterByPeriod(points, period, today);
  const first = visible[0];
  const last = visible.at(-1);
  const change = first && last ? last.value - first.value : 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {visible.length > 1 && first ? (
            <>
              Pokytis nuo {first.date}:{" "}
              <span className="font-medium text-foreground tabular-nums">{formatMoney(change, currency, { sign: true })}</span>
              , įskaitant įmokas
            </>
          ) : (
            "Turto augimas"
          )}
        </p>
        <div role="group" aria-label="Laikotarpis" className="flex rounded-lg bg-muted p-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === period}
              onClick={() => setPeriod(p)}
              className={cn(
                "h-9 min-w-11 rounded-md px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                p === period ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {visible.length > 1 ? (
        <>
          <div className="mt-4 h-56 sm:h-72" role="img" aria-label={`Grynojo turto grafikas nuo ${first!.date} iki ${last!.date}`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={visible.map((p) => ({ time: toTime(p.date), value: p.value }))}
                margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid vertical={false} stroke="var(--grid)" />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(time: number) => toIso(time).slice(2)}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={40}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  width="auto"
                  tickFormatter={formatAxis}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as { time: number; value: number } | undefined;
                    if (!active || !point) return null;
                    return (
                      <div className="rounded-md border bg-popover px-3 py-2 text-sm">
                        <p className="text-xs text-muted-foreground">{toIso(point.time)}</p>
                        <p className="font-medium tabular-nums">{formatMoney(point.value, currency)}</p>
                      </div>
                    );
                  }}
                />
                <Area
                  dataKey="value"
                  type="linear"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  fill="var(--primary)"
                  fillOpacity={0.1}
                  baseValue="dataMin"
                  dot={visible.length <= 12 ? { r: 3, fill: "var(--primary)", strokeWidth: 0, fillOpacity: 1 } : false}
                  activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-3 text-sm">
            <summary className="inline-block py-1 text-muted-foreground underline underline-offset-4">Rodyti lentelę</summary>
            <div className="mt-2 max-h-64 overflow-y-auto">
              <table className="w-full tabular-nums">
                <thead className="sr-only">
                  <tr><th>Data</th><th>Grynasis turtas</th></tr>
                </thead>
                <tbody>
                  {visible.toReversed().map((p) => (
                    <tr key={p.date} className="border-b last:border-0">
                      <td className="py-1.5">{p.date}</td>
                      <td className="py-1.5 text-right">{formatMoney(p.value, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <div className="mt-4 grid h-40 place-items-center rounded-lg bg-muted px-6 text-center text-sm text-muted-foreground">
          <p>
            {points.length > 1
              ? "Šiuo laikotarpiu yra tik vienas įrašas. Pasirinkite ilgesnį."
              : "Turto vertė įrašoma kasdien, kai atidarote šį puslapį. Grafikas atsiras nuo antros dienos."}
          </p>
        </div>
      )}
    </div>
  );
}
