"use client";

import { useEffect, useRef, useState } from "react";
import type { RingScene } from "@/components/dashboard/ring-scene";
import type { AllocationKey } from "@/lib/finance";
import { formatMoney, formatPercent } from "@/lib/format";
import { ALLOCATION_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Spalva priklauso nuo turto rūšies, ne nuo vietos sąraše. */
const COLORS: Record<AllocationKey, string> = {
  STOCK: "#f1e6da",
  BITCOIN: "#ff4a17",
  ETF: "#7f8796",
  CRYPTO: "#ffb27a",
  PENSION_FUND: "#4d5264",
  CASH: "#8c2c12",
  OTHER: "#d6a03c",
};

export interface Slice {
  key: AllocationKey;
  value: number;
  percent: number;
}

/** Plokščias žiedas naršyklėms be WebGL. */
function flatRing(slices: Slice[]): string {
  let from = 0;
  const stops = slices.map((s) => {
    const to = from + s.percent;
    const stop = `${COLORS[s.key]} ${from}% ${to}%`;
    from = to;
    return stop;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

/** 3D žiedas. Perspektyva iškreipia dalių dydžius, todėl tikslūs procentai ir sumos yra sąraše. */
export function AllocationChart({ slices, currency }: { slices: Slice[]; currency: string }) {
  const container = useRef<HTMLDivElement>(null);
  const scene = useRef<RingScene | null>(null);
  const wasShown = useRef(false);
  const [selectedKey, setSelectedKey] = useState<AllocationKey | null>(null);
  const [isFlat, setIsFlat] = useState(false);
  const selected = slices.find((s) => s.key === selectedKey) ?? null;
  const activeKey = selected?.key ?? null;
  const total = slices.reduce((acc, s) => acc + s.value, 0);
  const toggle = (key: AllocationKey) => setSelectedKey((current) => (current === key ? null : key));

  // Serveris po kiekvieno atnaujinimo atsiunčia naują masyvą; scena perkuriama tik pasikeitus vertėms.
  const shape = JSON.stringify(slices.map((s) => ({ key: s.key, value: s.value, color: COLORS[s.key] })));

  useEffect(() => {
    let isCancelled = false;
    let created: RingScene | null = null;
    import("@/components/dashboard/ring-scene")
      .then(({ createRingScene }) => {
        if (isCancelled || !container.current) return;
        created = createRingScene(container.current, {
          items: JSON.parse(shape),
          onPick: (key) => toggle(key as AllocationKey),
          entrance: !wasShown.current,
        });
        wasShown.current = true;
        scene.current = created;
        created.select(container.current.dataset.selected || null);
      })
      .catch((error: unknown) => {
        console.error("3D žiedo parodyti nepavyko", error);
        if (!isCancelled) setIsFlat(true);
      });
    return () => {
      isCancelled = true;
      created?.dispose();
      scene.current = null;
    };
  }, [shape]);

  useEffect(() => scene.current?.select(activeKey), [activeKey]);

  return (
    <div className="flex flex-1 flex-col gap-3 sm:max-xl:flex-row sm:max-xl:items-center sm:max-xl:gap-8">
      <div className="relative -mx-2 h-72 shrink-0 select-none sm:max-xl:mx-0 sm:max-xl:w-1/2">
        <div ref={container} aria-hidden data-testid="allocation-ring" data-selected={activeKey ?? ""} className="size-full overflow-hidden">
          {isFlat && (
            <div
              className="mx-auto aspect-square h-full rounded-full"
              style={{ background: flatRing(slices), mask: "radial-gradient(closest-side, transparent 72%, #000 73%)" }}
            />
          )}
        </div>
        <div aria-live="polite" className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <p className="text-xs text-muted-foreground">{selected ? ALLOCATION_LABELS[selected.key] : "Visas turtas"}</p>
          <p className="text-xl font-semibold tracking-tight tabular-nums">{formatMoney(selected?.value ?? total, currency)}</p>
          {selected && <p className="text-xs text-muted-foreground tabular-nums">{formatPercent(selected.percent)}</p>}
        </div>
      </div>

      <ul className="min-w-0 sm:max-xl:flex-1">
        {slices.map((s) => {
          const isSelected = s === selected;
          return (
            <li key={s.key}>
              <button
                type="button"
                aria-pressed={isSelected}
                aria-label={`${ALLOCATION_LABELS[s.key]}: ${formatMoney(s.value, currency)}, ${formatPercent(s.percent)}`}
                onClick={() => toggle(s.key)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring xl:min-h-9",
                  isSelected ? "bg-secondary font-semibold" : "hover:bg-muted",
                )}
              >
                <span aria-hidden className="size-2.5 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: COLORS[s.key] }} />
                <span className="min-w-0 flex-1 truncate">{ALLOCATION_LABELS[s.key]}</span>
                <span className={cn("whitespace-nowrap tabular-nums", !isSelected && "text-muted-foreground")}>
                  {formatMoney(s.value, currency)}
                </span>
                <span className="w-14 shrink-0 text-right font-semibold whitespace-nowrap tabular-nums">{formatPercent(s.percent)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
