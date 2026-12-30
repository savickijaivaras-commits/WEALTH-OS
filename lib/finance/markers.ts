import { dec } from "./decimal";
import { isInterest } from "./loans";
import type { ClassKey } from "./classes";
import type { AssetType, FinanceTransaction } from "./types";

export type MarkerKind = "BUY" | "SELL" | "DIVIDEND" | "INTEREST" | "DEPOSIT" | "WITHDRAWAL";

/** Grafike žymima operacija. */
export interface OperationMarker {
  date: string;
  kind: MarkerKind;
  /** Turto simbolis arba pavadinimas; įmokoms ir išėmimams tuščias. */
  name: string;
  /** Teigiama suma bazine valiuta operacijos dienos kursu. null – kurso nėra. */
  amount: number | null;
  classKey: ClassKey;
}

/** Mokesčiai ir korekcijos, išskyrus sutelktinio financavimo palūkanas, grafike nežymimi: jie nėra vartotojo sandoriai. */
export function listMarkers(
  transactions: readonly FinanceTransaction[],
  assets: readonly { id: string; symbol: string; type: AssetType }[],
  platformIds: ReadonlySet<string> = new Set(),
): OperationMarker[] {
  const assetOf = new Map(assets.map((a) => [a.id, a]));
  return transactions.flatMap((t): OperationMarker[] => {
    const fx = dec(t.fxRate);
    const base = { date: t.tradeDate };
    const isPlatform = platformIds.has(t.accountId);
    if (isPlatform && isInterest(t)) {
      return [{ ...base, kind: "INTEREST", name: "", amount: dec(t.amount).times(fx).toNumber(), classKey: "LOAN" }];
    }
    if (t.type === "DEPOSIT" || t.type === "WITHDRAWAL") {
      return [{ ...base, kind: t.type, name: "", amount: dec(t.amount).times(fx).toNumber(), classKey: isPlatform ? "LOAN" : "CASH" }];
    }
    const asset = t.assetId ? assetOf.get(t.assetId) : undefined;
    if (!asset || (t.type !== "BUY" && t.type !== "SELL" && t.type !== "DIVIDEND")) return [];
    const gross = dec(t.quantity).times(dec(t.price));
    const amount = {
      BUY: gross.plus(dec(t.fee)),
      SELL: gross.minus(dec(t.fee)),
      DIVIDEND: dec(t.amount).minus(dec(t.tax)).minus(dec(t.fee)),
    }[t.type];
    return [{ ...base, kind: t.type, name: asset.symbol, amount: amount.times(fx).toNumber(), classKey: asset.type }];
  });
}

export interface MarkerCluster {
  kind: MarkerKind;
  x: number;
  markers: OperationMarker[];
}

/**
 * Sujungia tos pačios rūšies žymas, kurios ekrane persidengtų.
 * Taškelis stovi ties grupės vidurkiu, todėl viena operacija visada lieka tiksliai savo dienoje.
 */
export function clusterMarkers(
  markers: readonly OperationMarker[],
  toX: (date: string) => number,
  minGap: number,
): MarkerCluster[] {
  const clusters: (MarkerCluster & { start: number; sum: number })[] = [];
  for (const m of [...markers].sort((a, b) => a.date.localeCompare(b.date))) {
    const x = toX(m.date);
    const last = clusters.findLast((c) => c.kind === m.kind);
    if (last && x - last.start < minGap) {
      last.markers.push(m);
      last.sum += x;
      last.x = last.sum / last.markers.length;
    } else {
      clusters.push({ kind: m.kind, x, start: x, sum: x, markers: [m] });
    }
  }
  return clusters.map(({ kind, x, markers: own }) => ({ kind, x, markers: own }));
}

/** Linijos aukštis tarp dviejų žinomų taškų; už kraštų – artimiausio taško. */
export function interpolate(points: readonly { time: number; value: number }[], time: number): number {
  const next = points.findIndex((p) => p.time >= time);
  if (next === -1) return points.at(-1)!.value;
  const to = points[next]!;
  const from = points[next - 1];
  if (!from || to.time === from.time) return to.value;
  return from.value + ((to.value - from.value) * (time - from.time)) / (to.time - from.time);
}
