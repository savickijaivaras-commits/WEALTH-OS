"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPrice } from "@/lib/format";

/** Išmoka už vieną akciją: laiptelis aukštyn – dividendas padidintas. */
export function RateChart({ symbol, currency, rates, until }: {
  symbol: string;
  currency: string;
  rates: { date: string; rate: number }[];
  /** Paskutinis dydis galioja iki šios dienos. */
  until: string;
}) {
  const toPoint = (r: { date: string; rate: number }, date = r.date) => ({ ...r, time: Date.parse(`${date}T00:00:00Z`) });
  const values = rates.map((r) => r.rate);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  // Mažiausias rodomas skirtumas – 4 %, kad cento dalies pokytis neatrodytų kaip šuolis.
  const margin = Math.max(high * 0.04 - (high - low), (high - low) * 0.2) / 2;
  return (
    <div className="h-20" role="img" aria-label={`${symbol} dividendas už akciją nuo ${rates[0]!.date} iki ${rates.at(-1)!.date}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={[...rates.map((r) => toPoint(r)), toPoint(rates.at(-1)!, until)]}
          margin={{ top: 6, right: 6, bottom: 6, left: 6 }}
          accessibilityLayer={false}
        >
          <XAxis dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]} hide />
          <YAxis domain={[low - margin, high + margin]} hide />
          <Tooltip
            cursor={{ stroke: "var(--foreground)", strokeWidth: 1 }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as { date: string; rate: number } | undefined;
              if (!active || !point) return null;
              return (
                <div className="rounded-md border bg-popover px-3 py-2 text-sm tabular-nums">
                  <p className="text-muted-foreground">{point.date}</p>
                  <p className="font-semibold">{formatPrice(point.rate, currency)}</p>
                </div>
              );
            }}
          />
          <Line
            dataKey="rate" type="stepAfter" stroke="var(--series-main)" strokeWidth={2} isAnimationActive={false}
            dot={false}
            activeDot={{ r: 5, stroke: "var(--background)", strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
