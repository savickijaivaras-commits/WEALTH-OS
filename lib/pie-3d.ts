/** Pasvirusios trimatės skritulinės diagramos geometrija SVG koordinatėmis. Kampai – laipsniais: 90° yra arčiausiai žiūrovo. */

export const PIE = { width: 320, height: 226, cx: 160, cy: 98, rx: 138, ry: 80, depth: 30, offset: 12 } as const;

const START = 270;

export interface PieSlice {
  key: string;
  start: number;
  end: number;
  /** Viršutinė plokštuma. */
  top: string;
  /** Kiek pasislenka pasirinkta dalis. */
  shift: { x: number; y: number };
  /** Vieta užrašui ant viršaus. */
  label: { x: number; y: number };
}

export interface PieWall {
  key: string;
  kind: "side" | "cut";
  d: string;
}

export interface Pie3D {
  slices: PieSlice[];
  /** Šoninės sienelės nuo tolimiausios iki artimiausios. Viršus piešiamas po jų. */
  walls: PieWall[];
}

const round = (n: number) => Math.round(n * 100) / 100;
const cos = (deg: number) => Math.cos((deg * Math.PI) / 180);
const sin = (deg: number) => Math.sin((deg * Math.PI) / 180);

function point(deg: number, dy = 0, scale = 1): string {
  return `${round(PIE.cx + PIE.rx * scale * cos(deg))} ${round(PIE.cy + PIE.ry * scale * sin(deg) + dy)}`;
}

/** Lankas dalijamas pusiau, nes SVG viso apskritimo vienu lanku nenubrėžia. */
function arc(from: number, to: number, dy = 0): string {
  const sweep = to > from ? 1 : 0;
  const half = (from + to) / 2;
  return [half, to].map((deg) => `A${PIE.rx} ${PIE.ry} 0 0 ${sweep} ${point(deg, dy)}`).join("");
}

function cut(deg: number): string {
  const { cx, cy, depth } = PIE;
  return `M${cx} ${cy}L${point(deg)}L${point(deg, depth)}L${cx} ${cy + depth}Z`;
}

export function buildPie3D(items: readonly { key: string; value: number }[]): Pie3D {
  const positive = items.filter((i) => i.value > 0);
  const total = positive.reduce((acc, i) => acc + i.value, 0);
  const isWhole = positive.length === 1;
  const slices: PieSlice[] = [];
  const pieces: { distance: number; walls: PieWall[] }[] = [];

  let before = 0;
  for (const { key, value } of positive) {
    const start = START + (before / total) * 360;
    before += value;
    const end = START + (before / total) * 360;
    const middle = (start + end) / 2;

    slices.push({
      key,
      start,
      end,
      top: isWhole
        ? `M${point(start)}${arc(start, end)}Z`
        : `M${PIE.cx} ${PIE.cy}L${point(start)}${arc(start, end)}Z`,
      shift: isWhole
        ? { x: 0, y: 0 }
        : { x: round(PIE.offset * cos(middle)), y: round(PIE.offset * (PIE.ry / PIE.rx) * sin(middle)) },
      label: isWhole
        ? { x: PIE.cx, y: PIE.cy }
        : { x: round(PIE.cx + PIE.rx * 0.66 * cos(middle)), y: round(PIE.cy + PIE.ry * 0.66 * sin(middle)) },
    });

    // Artimiausiame taške (450°) dalis perskeliama: kiekvienoje pusėje sienelės eina iš galo į priekį.
    const front = START + 180;
    const bounds = start < front && end > front ? [start, front, end] : [start, end];
    for (let i = 0; i + 1 < bounds.length; i++) {
      const from = bounds[i]!;
      const to = bounds[i + 1]!;
      const walls: PieWall[] = [];
      // Pjūvis matomas tik tada, kai jo plokštuma atsukta į žiūrovą.
      if (!isWhole && from === start && cos(start) < 0) walls.push({ key, kind: "cut", d: cut(start) });
      if (!isWhole && to === end && cos(end) > 0) walls.push({ key, kind: "cut", d: cut(end) });
      const visibleFrom = Math.max(from, 360);
      const visibleTo = Math.min(to, 540);
      if (visibleTo > visibleFrom) {
        walls.push({
          key,
          kind: "side",
          d: `M${point(visibleFrom)}${arc(visibleFrom, visibleTo)}L${point(visibleTo, PIE.depth)}${arc(visibleTo, visibleFrom, PIE.depth)}Z`,
        });
      }
      pieces.push({ distance: Math.abs((from + to) / 2 - front), walls });
    }
  }

  pieces.sort((a, b) => b.distance - a.distance);
  return { slices, walls: pieces.flatMap((p) => p.walls) };
}
