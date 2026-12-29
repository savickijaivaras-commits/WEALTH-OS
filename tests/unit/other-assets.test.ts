import { describe, expect, it } from "vitest";
import { lastValueChange, otherAssetProfit, otherAssetTotals, replayOtherAssets } from "@/lib/finance/other-assets";
import { otherAssetSchema } from "@/lib/validations/finance";

const item = (value: string, purchase_cost: string | null, currency = "EUR") => ({ value, purchase_cost, currency });

describe("kito turto pelnas", () => {
  it("pelnas ir procentas nuo pirkimo sumos", () => {
    const r = otherAssetProfit(item("150.30", "100"))!;
    expect([r.profit.toString(), r.percent!.toString()]).toEqual(["50.3", "50.3"]);
    expect(otherAssetProfit(item("80", "100"))!.profit.toString()).toBe("-20");
  });

  it("be pirkimo sumos pelno nėra, o nuo nulio nėra procento", () => {
    expect(otherAssetProfit(item("10", null))).toBeNull();
    expect(otherAssetProfit(item("10", "0"))!.percent).toBeNull();
  });

  it("sumos: nežinoma pirkimo suma nedidina pelno, valiutos nesumaišomos", () => {
    const [eur, usd] = otherAssetTotals([item("150", "100"), item("1000", null), item("30", "20", "USD")]);
    expect([eur!.value, eur!.cost, eur!.profit].map(String)).toEqual(["1150", "100", "50"]);
    expect(eur!.withoutCost).toBe(1);
    expect([usd!.currency, usd!.profit.toString()]).toEqual(["USD", "10"]);
  });
});

describe("kito turto forma", () => {
  const base = { name: "Moneta", category: "PRECIOUS_METAL", value: "10", currency: "EUR", valuedAt: "2026-01-01" };
  it("pirkimo laukai nebūtini, tušti tampa null", () => {
    expect(otherAssetSchema.parse({ ...base, purchaseCost: "", purchasedAt: "", note: "" })).toMatchObject({
      purchaseCost: null, purchasedAt: null, note: null,
    });
  });
  it("ateities pirkimo data ir neigiama suma atmetamos", () => {
    expect(otherAssetSchema.safeParse({ ...base, purchasedAt: "2999-01-01" }).success).toBe(false);
    expect(otherAssetSchema.safeParse({ ...base, purchaseCost: "-1" }).success).toBe(false);
  });
});

describe("kito turto istorija", () => {
  const assets = [
    { id: "a", purchase_cost: "100", purchased_at: "2020-01-10", currency: "EUR" },
    { id: "b", purchase_cost: "50", purchased_at: "2021-01-10", currency: "EUR" },
  ];
  const valuations = [
    { assetId: "a", value: "180", currency: "EUR", date: "2026-02-22" },
    { assetId: "b", value: "60", currency: "EUR", date: "2026-02-22" },
    { assetId: "a", value: "200", currency: "EUR", date: "2026-05-01" },
  ];
  const replay = (dates: string[], more: Partial<Parameters<typeof replayOtherAssets>[0]> = {}) =>
    replayOtherAssets({ baseCurrency: "EUR", assets, valuations, rates: [], dates, ...more }).map(
      (r) => r && [r.value.toString(), r.cost?.toString() ?? null],
    );

  it("nuo pirkimo – pirkimo suma, vėliau – naujausias įvertinimas", () => {
    expect(replay(["2019-12-31", "2020-06-30", "2021-06-30", "2026-03-01", "2026-05-01"])).toEqual([
      null, ["100", "100"], ["150", "150"], ["240", "150"], ["260", "150"],
    ]);
  });

  it("be pirkimo duomenų turtas atsiranda nuo įvertinimo, o bendra pirkimo suma nežinoma", () => {
    const unknown = [assets[0]!, { ...assets[1]!, purchase_cost: null, purchased_at: null }];
    expect(replay(["2021-06-30", "2026-03-01"], { assets: unknown })).toEqual([["100", "100"], ["240", null]]);
  });

  it("be valiutos kurso dienos neįvertina, su kursu konvertuoja", () => {
    const usd = { assets: [{ ...assets[0]!, currency: "USD" }], valuations: [] };
    expect(replay(["2020-06-30"], usd)).toEqual([null]);
    expect(replay(["2020-06-30"], { ...usd, rates: [{ currency: "USD", rate: "0.9", date: "2020-06-01" }] })).toEqual([["90", "90"]]);
  });

  it("pokytis nuo ankstesnio įvertinimo", () => {
    const change = lastValueChange(valuations.filter((v) => v.assetId === "a"))!;
    expect([change.since, change.change.toString()]).toEqual(["2026-02-22", "20"]);
    expect(lastValueChange(valuations.filter((v) => v.assetId === "b"))).toBeNull();
  });
});
