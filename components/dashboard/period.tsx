"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { filterByPeriod, type Period } from "@/lib/finance/period";
import { formatMoney } from "@/lib/format";

/** Vienos dienos būsena. null – ta vertė tądien dar nebuvo įrašoma. */
export interface HistoryPoint {
  date: string;
  netWorth: number;
  /** Grynasis turtas be investicijų rezultato (grynasis turtas − bendras pelnas). */
  withoutReturn: number;
  investments: number;
  cash: number;
  bitcoin: number | null;
  pension: number | null;
}

interface PeriodState {
  period: Period;
  setPeriod: (period: Period) => void;
  points: HistoryPoint[];
  /** Iš viso įrašytų dienų, nepaisant pasirinkto laikotarpio. */
  total: number;
  currency: string;
}

const PeriodContext = createContext<PeriodState | null>(null);

/** Laikotarpis bendras grafikui, grynojo turto pokyčiui ir rodiklių kortelėms. */
export function PeriodProvider({
  history,
  today,
  currency,
  children,
}: {
  history: HistoryPoint[];
  today: string;
  currency: string;
  children: ReactNode;
}) {
  const [period, setPeriod] = useState<Period>("1Y");
  const value = useMemo(
    () => ({ period, setPeriod, points: filterByPeriod(history, period, today), total: history.length, currency }),
    [history, period, today, currency],
  );
  return <PeriodContext value={value}>{children}</PeriodContext>;
}

export function usePeriod(): PeriodState {
  const state = useContext(PeriodContext);
  if (!state) throw new Error("usePeriod naudojamas be PeriodProvider");
  return state;
}

export function NetWorthChange() {
  const { points, currency } = usePeriod();
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last || points.length < 2) return null;
  return (
    <p className="rounded-sm bg-black/60 px-2.5 py-1 text-sm font-semibold tabular-nums">
      {formatMoney(last.netWorth - first.netWorth, currency, { sign: true, digits: 0 })} nuo {first.date}
    </p>
  );
}
