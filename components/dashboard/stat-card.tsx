"use client";

import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/format";
import { usePeriod, type HistoryPoint } from "./period";

export function StatCard({
  label,
  value,
  metric,
}: {
  label: string;
  /** Suformatuota dabartinė vertė. */
  value: string;
  metric: "investments" | "cash" | "bitcoin" | "pension";
}) {
  const { points, currency } = usePeriod();
  const known = points.filter((p): p is HistoryPoint & Record<typeof metric, number> => p[metric] !== null);
  const [first, last] = [known[0], known.at(-1)];
  const hasTrend = known.length > 1 && first && last;

  return (
    <Card className="min-w-0 p-4" data-testid={`stat-${label}`}>
      <p className="text-sm text-foreground/90">{label}</p>
      <div className="my-3 h-[30px]" aria-hidden>
        {hasTrend && (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={known} margin={{ top: 2, right: 0, bottom: 2, left: 0 }} accessibilityLayer={false}>
              <YAxis hide domain={["dataMin", "dataMax"]} />
              <Line
                dataKey={metric}
                type="linear"
                stroke="var(--series-reference)"
                strokeWidth={1.75}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      <p className="text-lg leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums sm:text-[1.4375rem]">{value}</p>
      <p className="mt-0.5 text-[0.8125rem] text-muted-foreground tabular-nums">
        {hasTrend
          ? `${formatMoney(last[metric] - first[metric], currency, { sign: true, digits: 0 })} per laikotarpį`
          : "Pokyčio dar nėra"}
      </p>
    </Card>
  );
}
