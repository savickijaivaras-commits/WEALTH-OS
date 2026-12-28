"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAxis, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Viena išmoka (arba prognozė) bazine valiuta. */
export interface IncomeItem {
  date: string;
  symbol: string;
  net: number;
  tax: number;
}

const GROUPS = [
  { key: "month", label: "Mėnesiais" },
  { key: "quarter", label: "Ketvirčiais" },
  { key: "year", label: "Metais" },
] as const;
type Group = (typeof GROUPS)[number]["key"];

const groupOf = (date: string, group: Group) => {
  const year = date.slice(0, 4);
  if (group === "year") return year;
  if (group === "quarter") return `${year} Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
  return date.slice(0, 7);
};

function nextMonth(month: string) {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
}

interface Bucket {
  key: string;
  net: number;
  tax: number;
  bySymbol: [string, number][];
}

/** Laikotarpiai be išmokų lieka tušti, kad laiko ašis būtų tolygi. */
function toBuckets(items: readonly IncomeItem[], from: string, to: string, group: Group): Bucket[] {
  const buckets = new Map<string, Bucket>();
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    const key = groupOf(`${month}-01`, group);
    if (!buckets.has(key)) buckets.set(key, { key, net: 0, tax: 0, bySymbol: [] });
  }
  for (const item of items) {
    const bucket = buckets.get(groupOf(item.date, group));
    if (!bucket) continue;
    bucket.net += item.net;
    bucket.tax += item.tax;
    const known = bucket.bySymbol.find(([symbol]) => symbol === item.symbol);
    if (known) known[1] += item.net;
    else bucket.bySymbol.push([item.symbol, item.net]);
  }
  for (const bucket of buckets.values()) bucket.bySymbol.sort((a, b) => b[1] - a[1]);
  return [...buckets.values()];
}

const Key = ({ color, label }: { color: string; label: string }) => (
  <span className="flex items-center gap-2 text-muted-foreground">
    <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />
    {label}
  </span>
);

export function IncomeChart({
  items,
  from,
  to,
  currency,
  isForecast = false,
}: {
  items: readonly IncomeItem[];
  from: string;
  to: string;
  currency: string;
  isForecast?: boolean;
}) {
  const [group, setGroup] = useState<Group>("month");
  const data = toBuckets(items, from, to, isForecast ? "month" : group);
  const money = (value: number) => formatMoney(value, currency);
  const axisTick = { fill: "var(--muted-foreground)", fontSize: 12 };
  const netLabel = isForecast ? "Prognozė į rankas" : "Gauta į rankas";
  const netColor = isForecast ? "var(--series-reference)" : "var(--series-main)";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <Key color={netColor} label={netLabel} />
          <Key color="var(--bar)" label="Išskaitytas mokestis" />
        </div>
        {!isForecast && (
          <div role="group" aria-label="Grupavimas" className="flex gap-1.5">
            {GROUPS.map((g) => (
              <button
                key={g.key}
                type="button"
                aria-pressed={g.key === group}
                onClick={() => setGroup(g.key)}
                className={cn(
                  "h-11 rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  g.key === group ? "bg-foreground text-background" : "bg-muted hover:bg-accent",
                )}
              >
                {g.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        className={cn("mt-4", isForecast ? "h-52" : "h-64 sm:h-72")}
        role="img"
        aria-label={`${isForecast ? "Prognozuojami" : "Gauti"} dividendai nuo ${from} iki ${to}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="key" tick={axisTick} tickLine={false} axisLine={false} minTickGap={16} tickMargin={10} height={34} />
            <YAxis orientation="right" width="auto" tickFormatter={formatAxis} tick={axisTick} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: "var(--bar-track)" }}
              content={({ active, payload }) => {
                const bucket = payload?.[0]?.payload as Bucket | undefined;
                if (!active || !bucket) return null;
                return (
                  <div className="min-w-48 space-y-1 rounded-md border bg-popover px-3 py-2 text-sm tabular-nums">
                    <p className="flex justify-between gap-4 text-muted-foreground">
                      {bucket.key}
                      <strong className="font-semibold text-foreground">{money(bucket.net)}</strong>
                    </p>
                    {bucket.bySymbol.map(([symbol, net]) => (
                      <p key={symbol} className="flex justify-between gap-4">
                        <span className="text-muted-foreground">{symbol}</span>
                        {money(net)}
                      </p>
                    ))}
                    {bucket.tax > 0 && (
                      <p className="flex justify-between gap-4 border-t pt-1">
                        <span className="text-muted-foreground">Mokestis</span>
                        {money(bucket.tax)}
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <Bar dataKey="net" stackId="income" fill={netColor} maxBarSize={24} isAnimationActive={false} />
            <Bar
              dataKey="tax" stackId="income" fill="var(--bar)" maxBarSize={24} radius={[4, 4, 0, 0]}
              stroke="var(--background)" strokeWidth={1} isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
