import { describe, expect, it } from "vitest";
import { layoutRing } from "@/lib/ring-layout";

const item = (key: string, value: number) => ({ key, value });
const angle = (arc: { start: number; end: number }) => arc.end - arc.start;

describe("3D žiedo dalių išdėstymas", () => {
  it("dalys proporcingos vertėms ir sudaro visą žiedą", () => {
    const arcs = layoutRing([item("a", 50), item("b", 30), item("c", 20)], 0.4);
    expect(arcs.map((a) => angle(a) / (2 * Math.PI))).toEqual([0.5, 0.3, 0.2].map((n) => expect.closeTo(n)));
    expect(arcs[1]!.end).toBeCloseTo(arcs[0]!.start);
    expect(arcs[2]!.end).toBeCloseTo(arcs[1]!.start);
  });

  it("didžiausia dalis atsiduria žiedo gale", () => {
    const [, big] = layoutRing([item("a", 10), item("b", 80), item("c", 10)], 0.4);
    expect((big!.start + big!.end) / 2).toBeCloseTo(Math.PI / 2);
  });

  it("mažos dalys praplečiamos, o visų suma lieka pilnas žiedas", () => {
    const arcs = layoutRing([item("a", 1_000_000), item("b", 0.01), item("c", 70_000)], 0.4);
    expect(angle(arcs[1]!)).toBeCloseTo(0.4);
    expect(arcs.every((a) => angle(a) >= 0.4 - 1e-9)).toBe(true);
    expect(arcs.reduce((acc, a) => acc + angle(a), 0)).toBeCloseTo(2 * Math.PI);
  });

  it("viena dalis užima visą žiedą, o nulinės ir neigiamos nerodomos", () => {
    const arcs = layoutRing([item("a", 5), item("b", 0), item("c", -1)], 0.4);
    expect(arcs).toHaveLength(1);
    expect(angle(arcs[0]!)).toBeCloseTo(2 * Math.PI);
    expect(layoutRing([], 0.4)).toEqual([]);
  });
});
