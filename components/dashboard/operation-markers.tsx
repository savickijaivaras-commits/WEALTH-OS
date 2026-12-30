"use client";

import { useState } from "react";
import { usePlotArea, useXAxisScale, useYAxisScale, ZIndexLayer } from "recharts";
import { clusterMarkers, interpolate, type MarkerCluster, type MarkerKind, type OperationMarker } from "@/lib/finance/markers";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Pardavimas ir išėmimas – tuščiaviduriai žiedai, kad skirtumas matytųsi ir neskiriant spalvų. */
const KINDS: Record<MarkerKind, { label: string; color: string; hollow?: boolean }> = {
  BUY: { label: "Pirkimai", color: "var(--marker-buy)" },
  SELL: { label: "Pardavimai", color: "var(--marker-sell)", hollow: true },
  DIVIDEND: { label: "Dividendai", color: "var(--marker-dividend)" },
  INTEREST: { label: "Palūkanos", color: "var(--marker-dividend)" },
  DEPOSIT: { label: "Įmokos", color: "var(--marker-buy)" },
  WITHDRAWAL: { label: "Išėmimai", color: "var(--marker-sell)", hollow: true },
};
const ORDER = Object.keys(KINDS) as MarkerKind[];

const RADIUS = 5;
const GAP = 14;
/** Virš Recharts linijų (400) ir paryškinto taško po pele (1200): kitaip jis uždengia žymą ir jos informacija neatsidaro. */
const ABOVE_LINES = 1300;
/** Tiek eilučių telpa į paaiškinimą; likusios suskaičiuojamos. */
const MAX_LINES = 6;

const timeOf = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Kurios operacijų rūšys rodomos ir kuri žyma šiuo metu paliesta. */
export function useMarkers(markers: readonly OperationMarker[], hiddenAtFirst: readonly MarkerKind[] = []) {
  const [hidden, setHidden] = useState<readonly MarkerKind[]>(hiddenAtFirst);
  const [active, setActive] = useState<MarkerCluster | null>(null);
  return {
    kinds: ORDER.filter((k) => markers.some((m) => m.kind === k)),
    visible: markers.filter((m) => !hidden.includes(m.kind)),
    isHidden: (kind: MarkerKind) => hidden.includes(kind),
    toggle: (kind: MarkerKind) => {
      setActive(null);
      setHidden((h) => (h.includes(kind) ? h.filter((k) => k !== kind) : [...h, kind]));
    },
    /** Liečiant pirštu žyma lieka pasirinkta, kol paliečiama kita grafiko vieta. */
    active,
    setActive,
  };
}

type MarkerState = ReturnType<typeof useMarkers>;

function Dot({ kind }: { kind: MarkerKind }) {
  const { color, hollow } = KINDS[kind];
  return (
    <span
      aria-hidden
      className="size-2.5 shrink-0 rounded-full border-2"
      style={{ borderColor: color, background: hollow ? "transparent" : color }}
    />
  );
}

/** Kartu ir žymų paaiškinimas, ir jungikliai. */
export function MarkerLegend({ state, className }: { state: MarkerState; className?: string }) {
  if (state.kinds.length === 0) return null;
  return (
    <div role="group" aria-label="Operacijos grafike" className={cn("flex flex-wrap gap-x-1 text-sm", className)}>
      {state.kinds.map((kind) => {
        const isHidden = state.isHidden(kind);
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={!isHidden}
            onClick={() => state.toggle(kind)}
            className={cn(
              "flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              isHidden && "line-through opacity-60",
            )}
          >
            <Dot kind={kind} />
            {KINDS[kind].label}
          </button>
        );
      })}
    </div>
  );
}

/** Paliestos žymos operacijos su tiksliomis datomis. */
export function MarkerDetails({ cluster, currency }: { cluster: MarkerCluster; currency: string }) {
  const { markers, kind } = cluster;
  const total = markers.every((m) => m.amount !== null) ? markers.reduce((s, m) => s + m.amount!, 0) : null;
  const money = (value: number | null) => (value === null ? "Nėra kurso" : formatMoney(value, currency));
  return (
    <div data-testid="marker-details" className="min-w-48 space-y-1 rounded-md border bg-popover px-3 py-2 text-sm tabular-nums">
      <p className="flex items-center gap-2 font-semibold">
        <Dot kind={kind} />
        {KINDS[kind].label}
        {markers.length > 1 && <span className="ml-auto pl-4">{money(total)}</span>}
      </p>
      {markers.slice(0, MAX_LINES).map((m, i) => (
        <p key={i} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{m.date} <span className="inline-block max-w-32 truncate align-bottom text-foreground">{m.name}</span></span>
          {money(m.amount)}
        </p>
      ))}
      {markers.length > MAX_LINES && <p className="text-muted-foreground">ir dar {markers.length - MAX_LINES}</p>}
    </div>
  );
}

/** Žymos ant linijos operacijos dieną. Naudojama grafiko viduje. */
export function MarkerLayer({ state, line }: { state: MarkerState; line: readonly { time: number; value: number }[] }) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  const plot = usePlotArea();
  if (!xScale || !yScale || !plot || line.length === 0) return null;

  // Pirmieji pirkimai būna ankstesni už pirmą žinomą vertę, todėl piešiami grafiko pradžioje.
  const [start, end] = [line[0]!.time, line.at(-1)!.time];
  const toX = (date: string) => Number(xScale(Math.min(Math.max(timeOf(date), start), end)));
  const clusters = clusterMarkers(state.visible, toX, GAP);
  const lineX = line.map((p) => ({ time: Number(xScale(p.time)), value: p.value }));

  const placed: { x: number; y: number }[] = [];
  const dots = clusters
    .toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.x - b.x)
    .map((cluster) => {
      let y = Number(yScale(interpolate(lineX, cluster.x)));
      // Kitos rūšies žyma toje pačioje vietoje keliama virš jau esančios, o viršuje – leidžiama žemyn.
      const overlaps = () => placed.some((p) => Math.abs(p.x - cluster.x) < GAP - 2 && Math.abs(p.y - y) < GAP - 2);
      const step = y - 3 * GAP < plot.y ? GAP : -GAP;
      for (let i = 0; i < 6 && overlaps(); i++) y += step;
      placed.push({ x: cluster.x, y });
      return { cluster, y };
    });

  return (
    <ZIndexLayer zIndex={ABOVE_LINES}>
      {dots.map(({ cluster, y }) => {
        const { color, hollow } = KINDS[cluster.kind];
        const count = cluster.markers.length;
        const isActive = state.active?.kind === cluster.kind && state.active.x === cluster.x;
        const r = count > 1 ? RADIUS + 2 : RADIUS;
        return (
          <g
            key={`${cluster.kind}-${cluster.x}`}
            data-testid={`marker-${cluster.kind}`}
            data-count={count}
            onPointerEnter={() => state.setActive(cluster)}
            onPointerLeave={(e) => e.pointerType === "mouse" && state.setActive(null)}
            onClick={() => state.setActive(cluster)}
          >
            <circle cx={cluster.x} cy={y} r={r + 2 + (isActive ? 1.5 : 0)} fill={isActive ? "#ffffff" : "var(--background)"} />
            <circle
              cx={cluster.x} cy={y} r={hollow ? r - 1 : r}
              fill={hollow ? "var(--background)" : color} stroke={hollow ? color : "none"} strokeWidth={2}
            />
            {count > 1 && (
              <text x={cluster.x} y={y} dy="0.35em" textAnchor="middle" fontSize={9} fontWeight={700} fill="#ffffff" pointerEvents="none">
                {count > 99 ? "99" : count}
              </text>
            )}
            {/* Didesnis nei pats taškelis plotas, kad pataikytų ir pirštu. */}
            <circle cx={cluster.x} cy={y} r={11} fill="transparent" />
          </g>
        );
      })}
    </ZIndexLayer>
  );
}
