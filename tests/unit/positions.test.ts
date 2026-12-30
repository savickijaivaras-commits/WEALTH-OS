import { describe, expect, it } from "vitest";
import { calculatePositions, InsufficientQuantityError } from "@/lib/finance";
import { buy, sell, tx } from "./helpers";

const only = (...args: Parameters<typeof calculatePositions>) => calculatePositions(...args)[0]!;

describe("pirkimai", () => {
  it("savikaina apima kiekį × kainą ir komisinius", () => {
    const p = only([buy("2026-01-01", "A", "10", "100", { fee: "5" })]);
    expect(p.quantity.toString()).toBe("10");
    expect(p.costBasis.toString()).toBe("1005");
    expect(p.averageCost.toString()).toBe("100.5");
    expect(p.realizedPnL.toString()).toBe("0");
  });

  it("kelių pirkimų savikaina yra vidutinė svertinė", () => {
    // (10×100 + 30×200) / 40 = 175
    const p = only([buy("2026-01-01", "A", "10", "100"), buy("2026-02-01", "A", "30", "200")]);
    expect(p.averageCost.toString()).toBe("175");
  });

  it("nepraranda tikslumo su mažais kriptovaliutų kiekiais", () => {
    const p = only([
      buy("2026-01-01", "BTC", "0.1", "0.1"),
      buy("2026-01-02", "BTC", "0.2", "0.1"),
      buy("2026-01-03", "BTC", "0.000000000000000001", "0"),
    ]);
    expect(p.quantity.toString()).toBe("0.300000000000000001");
    expect(p.costBasis.toString()).toBe("0.03");
  });

  it("užsienio valiutos savikaina skaičiuojama operacijos dienos kursu", () => {
    const p = only([buy("2026-01-01", "A", "10", "100", { currency: "USD", fee: "10", fxRate: "0.9" })]);
    expect(p.costBasis.toString()).toBe("909");
  });
});

describe("pardavimai", () => {
  it("dalinis pardavimas realizuoja pelną ir nekeičia vidutinės savikainos", () => {
    const p = only([
      buy("2026-01-01", "A", "10", "100"),
      buy("2026-02-01", "A", "30", "200"),
      sell("2026-03-01", "A", "20", "250", { fee: "10" }),
    ]);
    // (20×250 − 10) − 20×175 = 1490
    expect(p.realizedPnL.toString()).toBe("1490");
    expect(p.quantity.toString()).toBe("20");
    expect(p.costBasis.toString()).toBe("3500");
    expect(p.averageCost.toString()).toBe("175");
  });

  it("pardavimas pigiau už savikainą duoda realizuotą nuostolį", () => {
    const p = only([buy("2026-01-01", "A", "10", "100"), sell("2026-02-01", "A", "4", "80")]);
    expect(p.realizedPnL.toString()).toBe("-80");
  });

  it("visiškai uždaryta pozicija nepalieka savikainos likučio", () => {
    const p = only([
      buy("2026-01-01", "A", "3", "0.33333333"),
      sell("2026-02-01", "A", "1", "1"),
      sell("2026-02-02", "A", "2", "1"),
    ]);
    expect(p.quantity.isZero()).toBe(true);
    expect(p.costBasis.isZero()).toBe(true);
    expect(p.realizedPnL.toString()).toBe("2.00000001");
  });

  it("po uždarymo naujas pirkimas pradeda naują savikainą", () => {
    const p = only([
      buy("2026-01-01", "A", "1", "100"),
      sell("2026-02-01", "A", "1", "150"),
      buy("2026-03-01", "A", "1", "300"),
    ]);
    expect(p.averageCost.toString()).toBe("300");
    expect(p.realizedPnL.toString()).toBe("50");
  });

  it("valiutos kurso pokytis įeina į realizuotą pelną", () => {
    const p = only([
      buy("2026-01-01", "A", "10", "100", { currency: "USD", fxRate: "0.9" }),
      sell("2026-02-01", "A", "10", "100", { currency: "USD", fxRate: "0.95" }),
    ]);
    expect(p.realizedPnL.toString()).toBe("50");
  });

  it("neleidžia parduoti daugiau nei turima, taip pat ir atgaline data", () => {
    expect(() =>
      calculatePositions([buy("2026-01-01", "A", "1", "10"), sell("2026-01-02", "A", "1.00000001", "10")]),
    ).toThrow(InsufficientQuantityError);
    expect(() =>
      calculatePositions([buy("2026-01-05", "A", "1", "10"), sell("2026-01-02", "A", "1", "10")]),
    ).toThrow(InsufficientQuantityError);
  });

  it("tą pačią dieną pirkimas apskaitomas prieš pardavimą", () => {
    const p = only([sell("2026-01-01", "A", "1", "12"), buy("2026-01-01", "A", "1", "10")]);
    expect(p.realizedPnL.toString()).toBe("2");
  });
});

describe("korekcijos", () => {
  it("akcijų padalijimas keičia kiekį, bet ne savikainą", () => {
    const p = only([
      buy("2026-01-01", "A", "10", "100"),
      tx("ADJUSTMENT", "2026-02-01", { assetId: "A", quantity: "10" }),
    ]);
    expect(p.quantity.toString()).toBe("20");
    expect(p.costBasis.toString()).toBe("1000");
    expect(p.averageCost.toString()).toBe("50");
  });

  it("nurašyta pozicija tampa realizuotu nuostoliu", () => {
    const p = only([
      buy("2026-01-01", "A", "10", "100"),
      tx("ADJUSTMENT", "2026-02-01", { assetId: "A", quantity: "-10" }),
    ]);
    expect(p.realizedPnL.toString()).toBe("-1000");
    expect(p.costBasis.isZero()).toBe(true);
  });
});

describe("savikaina pirkimo valiuta", () => {
  const usd = { currency: "USD" };
  const local = (...args: Parameters<typeof calculatePositions>) => {
    const cost = only(...args).averageCostLocal;
    return cost && `${cost.value} ${cost.currency}`;
  };

  it("nepriklauso nuo valiutos kurso ir apima komisinius", () => {
    expect(local([
      buy("2026-01-01", "A", "10", "100", { ...usd, fxRate: "0.9", fee: "10" }),
      buy("2026-02-01", "A", "10", "120", { ...usd, fxRate: "0.8", fee: "10" }),
      sell("2026-03-01", "A", "5", "300", { ...usd, fxRate: "0.7" }),
    ])).toBe("111 USD");
  });

  it("perkeltos akcijos savikaina įskaičiuojama, o padalijimas tik keičia kiekį", () => {
    expect(local([
      tx("ADJUSTMENT", "2026-01-01", { assetId: "A", quantity: "10", amount: "1000", ...usd, fxRate: "0.9" }),
      tx("ADJUSTMENT", "2026-02-01", { assetId: "A", quantity: "10" }),
    ])).toBe("50 USD");
  });

  it("skirtingomis valiutomis pirktai pozicijai bendros kainos nespėja", () => {
    const mixed = [buy("2026-01-01", "A", "1", "100", usd), buy("2026-02-01", "A", "1", "100")];
    expect(local(mixed)).toBeNull();
    expect(local([...mixed, sell("2026-03-01", "A", "2", "100"), buy("2026-04-01", "A", "1", "70", usd)])).toBe("70 USD");
  });
});
