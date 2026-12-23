"use client";

import { useState } from "react";
import type { AllocationKey } from "@/lib/finance";
import { formatMoney, formatPercent } from "@/lib/format";
import { ALLOCATION_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

const SHORT_LABELS: Record<AllocationKey, string> = {
  STOCK: "Akcijos",
  BITCOIN: "Bitcoin",
  ETF: "ETF",
  CRYPTO: "Kripto",
  PENSION_FUND: "Pensija",
  CASH: "Pinigai",
  OTHER: "Kita",
};

export interface Slice {
  key: AllocationKey;
  value: number;
  percent: number;
}

/** Stulpelio aukštis – dalis nuo didžiausios. Pasirinktos rūšies suma rodoma viršuje. */
export function AllocationChart({ slices, currency }: { slices: Slice[]; currency: string }) {
  const largest = slices.reduce((a, b) => (b.value > a.value ? b : a));
  const [selectedKey, setSelectedKey] = useState(largest.key);
  const selected = slices.find((s) => s.key === selectedKey) ?? largest;

  return (
    <div className="flex flex-1 flex-col">
      <div aria-live="polite">
        <p className="text-2xl font-semibold tracking-tight tabular-nums">{formatMoney(selected.value, currency)}</p>
        <p className="text-sm text-muted-foreground">
          {ALLOCATION_LABELS[selected.key]}, {formatPercent(selected.percent)} viso turto
        </p>
      </div>
      <div className="mt-5 flex min-h-60 flex-1">
        {slices.map((s) => {
          const isSelected = s === selected;
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${ALLOCATION_LABELS[s.key]}: ${formatMoney(s.value, currency)}, ${formatPercent(s.percent)}`}
              onClick={() => setSelectedKey(s.key)}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center gap-2 rounded-md py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !isSelected && "text-muted-foreground",
              )}
            >
              <span className="text-xs font-semibold whitespace-nowrap tabular-nums">{Math.round(s.percent)} %</span>
              <span aria-hidden className="relative w-[22px] flex-1 overflow-hidden rounded-[5px] bg-[var(--bar-track)]">
                <span
                  className="absolute inset-x-0 bottom-0 rounded-[5px]"
                  style={{
                    height: `${(s.value / largest.value) * 100}%`,
                    background: isSelected ? "var(--series-main)" : "var(--bar)",
                  }}
                />
              </span>
              <span className="text-xs whitespace-nowrap">{SHORT_LABELS[s.key]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
