import { describe, expect, it } from "vitest";
import { otherAssetProfit, otherAssetTotals } from "@/lib/finance/other-assets";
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
