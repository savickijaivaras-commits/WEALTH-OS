"use client";

import { useMemo, useState } from "react";
import type { AllocationKey } from "@/lib/finance";
import { formatMoney, formatPercent } from "@/lib/format";
import { ALLOCATION_LABELS } from "@/lib/labels";
import { buildPie3D, PIE } from "@/lib/pie-3d";
import { cn } from "@/lib/utils";

/** Spalva priklauso nuo turto rūšies, ne nuo vietos sąraše. Gretimos spalvos atskiriamos ir esant spalvų aklumui. */
const COLORS: Record<AllocationKey, string> = {
  STOCK: "#338ced",
  BITCOIN: "#ff4a17",
  ETF: "#00a888",
  CRYPTO: "#9887ef",
  PENSION_FUND: "#d28e05",
  CASH: "#e24d8b",
  OTHER: "#0aac23",
};

/** Siauresnėje dalyje procentai netelpa; jie vis tiek matomi sąraše. */
const MIN_LABELED_PERCENT = 8;

export interface Slice {
  key: AllocationKey;
  value: number;
  percent: number;
}

/** 3D skritulinė diagrama. Perspektyva iškreipia dalių dydžius, todėl tikslūs procentai ir sumos yra sąraše. */
export function AllocationChart({ slices, currency }: { slices: Slice[]; currency: string }) {
  const largest = slices.reduce((a, b) => (b.value > a.value ? b : a));
  const [selectedKey, setSelectedKey] = useState(largest.key);
  const selected = slices.find((s) => s.key === selectedKey) ?? largest;
  const pie = useMemo(() => buildPie3D(slices), [slices]);
  const byKey = new Map(slices.map((s) => [s.key as string, s]));
  const shift = new Map(pie.slices.map((s) => [s.key, s.shift]));

  const part = (key: string) => {
    const slice = byKey.get(key)!;
    const { x, y } = shift.get(key)!;
    return {
      onClick: () => setSelectedKey(slice.key),
      className: "cursor-pointer motion-safe:transition-transform motion-safe:duration-300",
      style: { transform: slice === selected ? `translate(${x}px, ${y}px)` : "translate(0px, 0px)" },
    };
  };

  return (
    <div className="flex flex-1 flex-col">
      <div aria-live="polite">
        <p className="text-2xl font-semibold tracking-tight tabular-nums">{formatMoney(selected.value, currency)}</p>
        <p className="text-sm text-muted-foreground">
          {ALLOCATION_LABELS[selected.key]}, {formatPercent(selected.percent)} viso turto
        </p>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 pt-3 sm:max-xl:flex-row sm:max-xl:gap-8">
        <svg
          aria-hidden
          data-testid="allocation-pie"
          viewBox={`0 0 ${PIE.width} ${PIE.height}`}
          className="w-full max-w-80 shrink-0 select-none sm:max-xl:w-1/2"
        >
          <defs>
            <linearGradient id="pie-side" gradientUnits="userSpaceOnUse" x1={PIE.cx - PIE.rx} x2={PIE.cx + PIE.rx} y1="0" y2="0">
              <stop offset="0" stopColor="#000" stopOpacity="0.36" />
              <stop offset="1" stopColor="#000" stopOpacity="0.5" />
            </linearGradient>
            <linearGradient
              id="pie-shine"
              gradientUnits="userSpaceOnUse"
              x1={PIE.cx - PIE.rx * 0.6}
              y1={PIE.cy - PIE.ry}
              x2={PIE.cx + PIE.rx * 0.5}
              y2={PIE.cy + PIE.ry}
            >
              <stop offset="0" stopColor="#fff" stopOpacity="0.26" />
              <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="pie-shadow">
              <stop offset="0.55" stopColor="#000" stopOpacity="0.55" />
              <stop offset="1" stopColor="#000" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx={PIE.cx} cy={PIE.cy + PIE.depth + 10} rx={PIE.rx + 16} ry={PIE.ry + 8} fill="url(#pie-shadow)" />
          {pie.walls.map((w) => (
            <g key={`${w.key}-${w.d}`} {...part(w.key)}>
              <path d={w.d} fill={COLORS[w.key as AllocationKey]} />
              <path d={w.d} fill={w.kind === "side" ? "url(#pie-side)" : "rgb(0 0 0 / 0.55)"} />
            </g>
          ))}
          {pie.slices.map((s) => (
            <g key={s.key} data-slice={s.key} {...part(s.key)}>
              <path d={s.top} fill={COLORS[s.key as AllocationKey]} />
              <path d={s.top} fill="url(#pie-shine)" stroke="#1b1b1e" strokeWidth={pie.slices.length > 1 ? 1.5 : 0} strokeLinejoin="round" />
              {byKey.get(s.key)!.percent >= MIN_LABELED_PERCENT && (
                <text
                  x={s.label.x}
                  y={s.label.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="fill-primary-foreground text-[13px] font-bold tabular-nums"
                >
                  {Math.round(byKey.get(s.key)!.percent)} %
                </text>
              )}
            </g>
          ))}
        </svg>

        <ul className="w-full min-w-0">
          {slices.map((s) => {
            const isSelected = s === selected;
            return (
              <li key={s.key} className="border-t first:border-t-0">
                <button
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${ALLOCATION_LABELS[s.key]}: ${formatMoney(s.value, currency)}, ${formatPercent(s.percent)}`}
                  onClick={() => setSelectedKey(s.key)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring xl:min-h-9",
                    isSelected ? "bg-secondary font-semibold" : "hover:bg-muted",
                  )}
                >
                  <span aria-hidden className="size-3 shrink-0 rounded-[4px]" style={{ background: COLORS[s.key] }} />
                  <span className="min-w-0 flex-1 truncate">{ALLOCATION_LABELS[s.key]}</span>
                  <span className={cn("whitespace-nowrap tabular-nums", !isSelected && "text-muted-foreground")}>
                    {formatMoney(s.value, currency)}
                  </span>
                  <span className="w-14 shrink-0 text-right font-semibold whitespace-nowrap tabular-nums">
                    {formatPercent(s.percent)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
