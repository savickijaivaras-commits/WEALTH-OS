import { describe, expect, it } from "vitest";
import { buildPortfolioSummary, classesOf, replayClasses, type AssetType, type ClassTotals } from "@/lib/finance";
import { buy, sell, tx } from "./helpers";

const assets: { id: string; type: AssetType }[] = [
  { id: "aapl", type: "STOCK" },
  { id: "msft", type: "STOCK" },
  { id: "vwce", type: "ETF" },
  { id: "btc", type: "BITCOIN" },
];
const plain = (totals: ClassTotals) =>
  Object.fromEntries(Object.entries(totals).map(([key, t]) => [key, [t.value.toString(), t.cost.toString()]]));
const price = (assetId: string, date: string, value: string, currency = "EUR") => ({ assetId, date, price: value, currency, source: "MANUAL" });

const transactions = [
  buy("2026-01-05", "aapl", "10", "100", { currency: "USD", fxRate: "0.9" }),
  buy("2026-01-05", "msft", "1", "200"),
  buy("2026-01-06", "vwce", "10", "100", { fee: "2" }),
  sell("2026-01-08", "vwce", "5", "120"),
  buy("2026-01-09", "btc", "0.1", "80000"),
];
const replay = (dates: string[], extra: Partial<Parameters<typeof replayClasses>[0]> = {}) =>
  replayClasses({
    baseCurrency: "EUR",
    assets,
    transactions,
    prices: [price("aapl", "2026-01-07", "110", "USD"), price("vwce", "2026-01-10", "130"), price("aapl", "2026-01-10", "120", "USD")],
    rates: [{ currency: "USD", rate: "0.9", date: "2026-01-05" }, { currency: "USD", rate: "0.8", date: "2026-01-10" }],
    dates,
    ...extra,
  }).map(plain);

describe("Turto klasių istorija", () => {
  it("kiekvienai dienai ima tik iki jos žinomas operacijas, kainas ir kursus", () => {
    expect(replay(["2026-01-04", "2026-01-07", "2026-01-08", "2026-01-10"])).toEqual([
      {},
      { STOCK: ["1190", "1100"], ETF: ["1000", "1002"] },
      { STOCK: ["1190", "1100"], ETF: ["600", "501"] },
      { STOCK: ["1160", "1100"], ETF: ["650", "501"], BITCOIN: ["8000", "8000"] },
    ]);
  });

  it("klasės, kurios dalies įvertinti negalima, nerodo, o kitas palieka", () => {
    expect(replay(["2026-01-07"], { rates: [] })).toEqual([{ ETF: ["1000", "1002"] }]);
  });

  it("visiškai parduota klasė lieka su nuliu", () => {
    const sold = [...transactions, sell("2026-01-11", "btc", "0.1", "90000")];
    expect(replay(["2026-01-11"], { transactions: sold })[0]!.BITCOIN).toEqual(["0", "0"]);
  });

  it("sutampa su tos pačios dienos suvestine", () => {
    const summary = buildPortfolioSummary({
      baseCurrency: "EUR",
      accounts: [],
      assets,
      transactions: [...transactions, tx("DEPOSIT", "2026-01-02", { amount: "5000" })],
      quotes: new Map([
        ["aapl", price("aapl", "2026-01-10", "120", "USD")],
        ["vwce", price("vwce", "2026-01-10", "130")],
      ]),
      rates: new Map([["USD", "0.8"]]),
      cashBalances: [],
      otherAssets: [],
      liabilities: [],
    });
    expect(plain(classesOf(summary, new Map(assets.map((a) => [a.id, a.type]))))).toEqual(replay(["2026-01-10"])[0]);
  });
});
