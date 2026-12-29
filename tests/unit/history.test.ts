import { describe, expect, it } from "vitest";
import { monthEnds, outdatedDays, rebuildHistory, trustedRates, valueOn, type FinanceTransaction } from "@/lib/finance";
import { buy, tx } from "./helpers";

const rebuild = (transactions: FinanceTransaction[], extra: Partial<Parameters<typeof rebuildHistory>[0]> = {}) =>
  rebuildHistory({
    baseCurrency: "EUR",
    accounts: [{ id: "broker", trackCash: true }],
    assets: [{ id: "a", type: "STOCK" }],
    transactions,
    prices: [],
    rateHistory: [],
    cashBalances: [],
    otherAssets: [],
    liabilities: [],
    end: "2026-04-10",
    ...extra,
  });

describe("Turto istorija", () => {
  it("tarp žinomų dienų kaina kinta tolygiai, už kraštų lieka artimiausia", () => {
    const known = [{ date: "2026-01-01", value: "10" }, { date: "2026-01-11", value: "20" }];
    expect(["2025-12-01", "2026-01-01", "2026-01-06", "2026-02-01"].map((d) => String(valueOn(known, d)))).toEqual(["10", "10", "15", "20"]);
    expect(valueOn([], "2026-01-01")).toBeNull();
  });

  it("mėnesių pabaigos baigiasi prieš pirmą įrašytą dieną", () => {
    expect(monthEnds("2025-12-15", "2026-03-31")).toEqual(["2025-12-31", "2026-01-31", "2026-02-28"]);
  });

  it("ataskaitos dieną vertė tiksli, o vėlesnės operacijos praeities nekeičia", () => {
    const points = rebuild(
      [
        tx("DEPOSIT", "2026-01-05", { amount: "1000" }),
        buy("2026-01-10", "a", "10", "50", { currency: "EUR" }),
        buy("2026-04-05", "a", "5", "80", { currency: "EUR" }),
      ],
      { prices: [{ assetId: "a", price: "60", currency: "EUR", date: "2026-02-28" }] },
    );
    expect(points.map((p) => p.date)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(points[1]!.summary.netWorth.toString()).toBe("1100");
    expect(points[1]!.summary.totalReturn.toString()).toBe("100");
  });

  it("vėliau suvedus senesnes operacijas, įrašyta diena perskaičiuojama", () => {
    const recorded = [
      { date: "2026-04-10", savedAt: "2026-04-10T20:00:00Z" },
      { date: "2026-04-12", savedAt: "2026-04-12T20:00:00Z" },
    ];
    expect(outdatedDays(recorded, [{ tradeDate: "2022-08-26", savedAt: "2026-04-11T08:00:00+00:00" }])).toEqual(["2026-04-10"]);
    expect(outdatedDays(recorded, [{ tradeDate: "2026-04-12", savedAt: "2026-04-12T08:00:00+00:00" }])).toEqual([]);

    const points = rebuild([buy("2026-03-10", "a", "10", "50")], {
      days: ["2026-04-10"],
      prices: [{ assetId: "a", price: "70", currency: "EUR", date: "2026-04-10" }],
    });
    expect(points.map((p) => p.date)).toEqual(["2026-03-31", "2026-04-10"]);
    expect(points[1]!.summary.portfolioValue.toString()).toBe("700");
  });

  it("kainų prieš akcijų padalijimą ir po jo nemaišo", () => {
    const [january, february] = rebuild(
      [
        buy("2026-01-10", "a", "10", "100"),
        tx("ADJUSTMENT", "2026-02-10", { assetId: "a", quantity: "90" }),
        buy("2026-03-10", "a", "1", "10"),
      ],
      { end: "2026-03-15" },
    );
    expect(january!.summary.portfolioValue.toString()).toBe("1000");
    expect(february!.summary.portfolioValue.toString()).toBe("1000");
  });

  it("kriptovaliutos atlygis kainos nenutraukia ir mėnesių nepraranda", () => {
    const points = rebuild(
      [buy("2026-01-10", "a", "10", "100"), tx("ADJUSTMENT", "2026-02-10", { assetId: "a", quantity: "1" })],
      { assets: [{ id: "a", type: "CRYPTO" }], end: "2026-03-15" },
    );
    expect(points.map((p) => [p.date, p.summary.portfolioValue.toString()])).toEqual([["2026-01-31", "1000"], ["2026-02-28", "1100"]]);
  });

  it("mėnesius, kurių įvertinti negalima, praleidžia", () => {
    expect(rebuild([tx("ADJUSTMENT", "2026-01-10", { assetId: "a", quantity: "5", amount: "100" })])).toEqual([]);
  });

  it("istorijai netinka seni importo kursai, tik ataskaitos pabaigos ir ECB", () => {
    const rates = [
      { date: "2025-03-31", source: "TRANSACTION" },
      { date: "2025-12-31", source: "TRANSACTION" },
      { date: "2026-01-02", source: "ECB" },
    ];
    const prices = [{ date: "2025-12-31", source: "IBKR" }, { date: "2025-03-31", source: "eodhd:O.US" }];
    expect(trustedRates(rates, prices).map((r) => r.date)).toEqual(["2025-12-31", "2026-01-02"]);
  });
});
