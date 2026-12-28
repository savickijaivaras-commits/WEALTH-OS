import { describe, expect, it } from "vitest";
import { buildPie3D } from "@/lib/pie-3d";

const item = (key: string, value: number) => ({ key, value });

describe("3D skritulinės diagramos geometrija", () => {
  it("dalių kampai atitinka vertes ir kartu sudaro visą skritulį", () => {
    const { slices } = buildPie3D([item("a", 50), item("b", 30), item("c", 20)]);
    expect(slices.map((s) => Math.round(s.end - s.start))).toEqual([180, 108, 72]);
    expect(slices.at(-1)!.end - slices[0]!.start).toBeCloseTo(360);
  });

  it("vienintelė dalis yra pilnas skritulys be pjūvių", () => {
    const { slices, walls } = buildPie3D([item("a", 5)]);
    expect(slices).toHaveLength(1);
    expect(slices[0]!.shift).toEqual({ x: 0, y: 0 });
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((w) => w.kind === "side")).toBe(true);
  });

  it("galinės dalys šono neturi, o priekinės piešiamos paskutinės", () => {
    const { walls } = buildPie3D([item("desine", 25), item("priekis", 50), item("kaire", 25)]);
    expect(walls.filter((w) => w.kind === "side").every((w) => w.key === "priekis")).toBe(true);
    expect(walls.at(-1)!.key).toBe("priekis");
  });

  it("nulinės ir neigiamos vertės nepiešiamos, o tuščias sąrašas nesugriūva", () => {
    expect(buildPie3D([item("a", 1), item("b", 0), item("c", -3)]).slices.map((s) => s.key)).toEqual(["a"]);
    expect(buildPie3D([])).toEqual({ slices: [], walls: [] });
  });

  it("labai maža dalis turi baigtines koordinates", () => {
    const { slices, walls } = buildPie3D([item("a", 1_000_000), item("b", 0.01)]);
    expect([...slices.map((s) => s.top), ...walls.map((w) => w.d)].join()).not.toMatch(/NaN|Infinity/);
  });
});
