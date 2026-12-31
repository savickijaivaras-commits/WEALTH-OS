import { describe, expect, it } from "vitest";
import { buildPortfolioSummary, splitCurrencyEffect, type FinanceTransaction } from "@/lib/finance";
import { buy } from "./helpers";

const usd = { currency: "USD" };
const split = (transactions: FinanceTransaction[], price: string, currency = "USD", rate = "0.9") => {
  const s = buildPortfolioSummary({
    baseCurrency: "EUR", accounts: [], assets: [{ id: "A", type: "ETF" }], transactions,
    quotes: new Map([["A", { price, currency, date: "2026-12-30", source: "MANUAL" }]]),
    rates: new Map([["USD", rate]]), cashBalances: [], otherAssets: [], liabilities: [],
  });
  const p = s.positions[0]!;
  const r = splitCurrencyEffect(p, "EUR");
  if (r) expect(r.price.plus(r.fx).minus(p.unrealizedPnL!).abs().lt("1e-20")).toBe(true);
  return r && [r.local, r.localPercent, r.price, r.fx].map((v) => v!.toDecimalPlaces(8).toString());
};

describe("pelnas pagal kainą ir valiutą", () => {
  it("kaina krito, o doleris pabrango", () => {
    // Savikaina 1000 USD = 800 EUR, vertė 950 USD = 855 EUR: 55 = −45 + 100.
    expect(split([buy("2026-01-01", "A", "10", "100", { ...usd, fxRate: "0.8" })], "95")).toEqual(["-50", "-5", "-45", "100"]);
  });

  it("keli pirkimai skirtingais kursais su komisiniais", () => {
    // Savikaina 2120 USD = 808 + 943,5 EUR, vertė 2400 USD = 2160 EUR: 408,5 = 252 + 156,5.
    expect(split([
      buy("2026-01-01", "A", "10", "100", { ...usd, fxRate: "0.8", fee: "10" }),
      buy("2026-02-01", "A", "10", "110", { ...usd, fxRate: "0.85", fee: "10" }),
    ], "120")).toEqual(["280", "13.20754717", "252", "156.5"]);
  });

  it("nerodoma, kai pirkta eurais, keliomis valiutomis arba kaina kita valiuta", () => {
    expect(split([buy("2026-01-01", "A", "1", "100")], "95", "EUR")).toBeNull();
    expect(split([buy("2026-01-01", "A", "1", "100", usd), buy("2026-01-02", "A", "1", "100")], "95")).toBeNull();
    expect(split([buy("2026-01-01", "A", "1", "100", usd)], "95", "EUR")).toBeNull();
    expect(split([buy("2026-01-01", "A", "1", "100", usd)], "0")).toBeNull();
  });
});
