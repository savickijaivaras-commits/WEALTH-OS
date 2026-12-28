import { describe, expect, it } from "vitest";
import { calculateYearlyCosts, type FinanceTransaction } from "@/lib/finance";
import { buy, sell, tx } from "./helpers";

const noted = (t: FinanceTransaction, note: string | null = null) => ({ ...t, note });

describe("Mokesčiai ir komisiniai", () => {
  it("sudeda pagal metus bazine valiuta, naujausi metai pirmi", () => {
    const years = calculateYearlyCosts([
      noted(buy("2025-01-10", "a", "1", "100", { fee: "1", currency: "USD", fxRate: "0.9" })),
      noted(sell("2026-02-10", "a", "1", "120", { fee: "2" })),
      noted(tx("DIVIDEND", "2026-03-10", { assetId: "a", amount: "10", tax: "1.5" })),
      noted(tx("FEE", "2026-04-10", { amount: "3" }), "Sąskaitos mokestis"),
      noted(tx("DEPOSIT", "2024-01-01", { amount: "500" })),
    ]);
    expect(years.map((y) => [y.year, y.commissions.toString(), y.taxes.toString(), y.other.toString()])).toEqual([
      ["2026", "2", "1.5", "3"],
      ["2025", "0.9", "0", "0"],
    ]);
  });

  it("IBKR mokesčių grąžinimus atima, palūkanų mokestį prideda, kitų korekcijų neliečia", () => {
    const [year] = calculateYearlyCosts([
      noted(tx("DIVIDEND", "2026-03-10", { assetId: "a", amount: "100", tax: "15" })),
      noted(tx("ADJUSTMENT", "2026-01-01", { amount: "4" }), "AAA(US0000000010) Cash Dividend USD 1 per Share - US Tax (už 2025-06-02)"),
      noted(tx("FEE", "2026-07-07", { amount: "2" }), "Withholding @ 20% on Credit Interest for Jun-2026"),
      noted(tx("ADJUSTMENT", "2026-07-06", { amount: "10" }), "USD Credit Interest for Jun-2026"),
      noted(tx("ADJUSTMENT", "2026-07-06", { amount: "-900" }), "Valiutos keitimas"),
    ]);
    expect(year).toMatchObject({ year: "2026" });
    expect([year!.commissions, year!.taxes, year!.other].map(String)).toEqual(["0", "13", "0"]);
  });
});
