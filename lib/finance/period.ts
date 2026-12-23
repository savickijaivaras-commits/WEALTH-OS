export const PERIODS = ["1M", "3M", "6M", "1Y", "3Y", "ALL"] as const;
export type Period = (typeof PERIODS)[number];

const MONTHS: Record<Exclude<Period, "ALL">, number> = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "3Y": 36 };

/** Laikotarpio pradžia (YYYY-MM-DD). Trumpesniame mėnesyje imama paskutinė jo diena. */
export function periodStart(period: Period, today: string): string | null {
  if (period === "ALL") return null;
  const [year, month, day] = today.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 - MONTHS[period], 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export function filterByPeriod<T extends { date: string }>(
  points: readonly T[],
  period: Period,
  today: string,
): T[] {
  const start = periodStart(period, today);
  return start === null ? [...points] : points.filter((p) => p.date >= start);
}
