"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { addDays, addMonths, daysBetween } from "@/lib/dates";
import { formatAxis, formatMoney } from "@/lib/format";
import type { DividendPoint } from "./period";

interface Payout {
  key: string;
  time: number;
  net: number;
  bySymbol: [string, number][];
}

/** Trumpame laikotarpyje rodoma kiekviena diena, ilgesniame – mėnesio suma. */
const DAILY_UP_TO_DAYS = 100;

/** Dividendai po turto grafiku ta pačia laiko ašimi. Skalė atskira, nes išmokos šimtus kartų mažesnės už turtą. */
export function DividendStrip({ from, to, dividends, currency }: {
  from: string;
  to: string;
  dividends: readonly DividendPoint[];
  currency: string;
}) {
  const isDaily = daysBetween(from, to) <= DAILY_UP_TO_DAYS;
  const payouts = new Map<string, Payout>();
  for (const d of dividends) {
    if (d.date <= from || d.date > to) continue;
    const key = isDaily ? d.date : d.date.slice(0, 7);
    const end = isDaily ? d.date : addDays(addMonths(`${key}-01`, 1), -1);
    const payout = payouts.get(key) ?? { key, time: Date.parse(`${end < to ? end : to}T00:00:00Z`), net: 0, bySymbol: [] };
    payouts.set(key, payout);
    payout.net += d.net;
    const known = payout.bySymbol.find(([symbol]) => symbol === d.symbol);
    if (known) known[1] += d.net;
    else payout.bySymbol.push([d.symbol, d.net]);
  }
  const data = [...payouts.values()].sort((a, b) => a.time - b.time);
  if (data.length === 0) return null;
  const total = data.reduce((sum, p) => sum + p.net, 0);
  const money = (value: number) => formatMoney(value, currency);

  return (
    <div className="mt-3 border-t pt-3">
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        <span aria-hidden className="size-2.5 rounded-[3px] bg-[var(--series-main)]" />
        Dividendai į rankas {isDaily ? "pagal dieną" : "per mėnesį"}, iš viso
        <strong className="font-semibold text-foreground tabular-nums">{money(total)}</strong>
      </p>
      <div className="mt-2 h-24" role="img" aria-label={`Dividendai nuo ${from} iki ${to}: ${money(total)}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <XAxis
              dataKey="time" type="number" scale="time" hide padding={{ left: 10, right: 10 }}
              domain={[Date.parse(`${from}T00:00:00Z`), Date.parse(`${to}T00:00:00Z`)]}
            />
            <YAxis
              orientation="right" width={56} tickCount={3} tickFormatter={formatAxis}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} axisLine={false}
            />
            <Tooltip
              cursor={false}
              content={({ active, payload }) => {
                const payout = payload?.[0]?.payload as Payout | undefined;
                if (!active || !payout) return null;
                return (
                  <div className="min-w-44 space-y-1 rounded-md border bg-popover px-3 py-2 text-sm tabular-nums">
                    <p className="flex justify-between gap-4 text-muted-foreground">
                      {payout.key}
                      <strong className="font-semibold text-foreground">{money(payout.net)}</strong>
                    </p>
                    {payout.bySymbol.toSorted((a, b) => b[1] - a[1]).map(([symbol, net]) => (
                      <p key={symbol} className="flex justify-between gap-4">
                        <span className="text-muted-foreground">{symbol}</span>
                        {money(net)}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            <Bar dataKey="net" fill="var(--series-main)" barSize={8} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}