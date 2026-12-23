"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { AllocationKey } from "@/lib/finance";
import { formatMoney, formatPercent } from "@/lib/format";
import { ALLOCATION_LABELS } from "@/lib/labels";

/** Spalva priklauso nuo turto rūšies, o ne nuo jos dydžio, todėl laikui bėgant nesikeičia. */
const COLORS: Record<AllocationKey, string> = {
  STOCK: "var(--series-stock)",
  BITCOIN: "var(--series-bitcoin)",
  ETF: "var(--series-etf)",
  CRYPTO: "var(--series-crypto)",
  PENSION_FUND: "var(--series-pension)",
  CASH: "var(--series-cash)",
  OTHER: "var(--series-other)",
};

export interface Slice {
  key: AllocationKey;
  value: number;
  percent: number;
}

export function AllocationChart({ slices, currency }: { slices: Slice[]; currency: string }) {
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row lg:flex-col 2xl:flex-row">
      <div className="size-44 shrink-0" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="key"
              innerRadius="66%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              stroke="var(--card)"
              strokeWidth={slices.length > 1 ? 2 : 0}
              isAnimationActive={false}
            >
              {slices.map((s) => (
                <Cell key={s.key} fill={COLORS[s.key]} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const slice = payload?.[0]?.payload as Slice | undefined;
                if (!active || !slice) return null;
                return (
                  <div className="rounded-md border bg-popover px-3 py-2 text-sm">
                    <p>{ALLOCATION_LABELS[slice.key]}</p>
                    <p className="font-medium tabular-nums">{formatPercent(slice.percent)}</p>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <table className="w-full text-sm">
        <thead className="sr-only">
          <tr><th>Turto rūšis</th><th>Vertė</th><th>Dalis</th></tr>
        </thead>
        <tbody>
          {slices.map((s) => (
            <tr key={s.key} className="border-b last:border-0">
              <td className="py-2 pr-2">
                <span className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-sm" style={{ background: COLORS[s.key] }} aria-hidden />
                  {ALLOCATION_LABELS[s.key]}
                </span>
              </td>
              <td className="py-2 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                {formatMoney(s.value, currency, { digits: 0 })}
              </td>
              <td className="w-16 py-2 text-right font-medium whitespace-nowrap tabular-nums">{formatPercent(s.percent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
