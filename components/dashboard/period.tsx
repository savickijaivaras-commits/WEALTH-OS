"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { ClassKey, OperationMarker } from "@/lib/finance";
import { filterByPeriod, PERIODS, type Period } from "@/lib/finance/period";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Turto klasės vertė ir turimų vienetų savikaina. Pinigai savikainos neturi. */
export interface ClassPoint {
  value: number;
  cost: number | null;
}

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
  /** Trūksta tų klasių, kurių tądien įvertinti negalima. */
  classes: Partial<Record<ClassKey, ClassPoint>>;
  /** Atkurta iš operacijų, o ne įrašyta tą dieną. */
  isRebuilt?: boolean;
}

/** Į rankas gauta išmoka bazine valiuta. */
export interface DividendPoint {
  date: string;
  symbol: string;
  net: number;
}

interface PeriodState {
  period: Period;
  setPeriod: (period: Period) => void;
  points: HistoryPoint[];
  dividends: readonly DividendPoint[];
  /** Pasirinkto laikotarpio operacijos. */
  markers: OperationMarker[];
  /** Iš viso įrašytų dienų, nepaisant pasirinkto laikotarpio. */
  total: number;
  currency: string;
}

const PeriodContext = createContext<PeriodState | null>(null);

/** Laikotarpis bendras grafikui, grynojo turto pokyčiui ir rodiklių kortelėms. */
export function PeriodProvider({
  history,
  dividends,
  markers,
  today,
  currency,
  children,
}: {
  history: HistoryPoint[];
  dividends: readonly DividendPoint[];
  markers: readonly OperationMarker[];
  today: string;
  currency: string;
  children: ReactNode;
}) {
  const [period, setPeriod] = useState<Period>("ALL");
  const value = useMemo(
    () => ({ period, setPeriod, points: filterByPeriod(history, period, today), dividends, markers: filterByPeriod(markers, period, today), total: history.length, currency }),
    [history, dividends, markers, period, today, currency],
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

export function PeriodPicker({ label, className }: { label: string; className?: string }) {
  const { period, setPeriod } = usePeriod();
  return (
    <div role="group" aria-label={label} className={cn("flex gap-1.5", className)}>
      {PERIODS.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={p === period}
          onClick={() => setPeriod(p)}
          className={cn(
            "h-11 flex-1 rounded-full text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            p === period ? "bg-foreground text-background" : "bg-muted hover:bg-accent",
          )}
        >
          {p}
        </button>
      ))}
    </div>
  );
}
