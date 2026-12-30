import { describe, expect, it } from "vitest";
import { addMonths } from "@/lib/dates";
import {
  calculateDividendPositions,
  calculateDividendYears,
  calculatePositionReturn,
  calculateReceivedDividends,
  dec,
  explainIncomeChange,
  listDividends,
  listTaxCorrections,
  paymentsPerYear,
  sum,
  type FinanceTransaction,
} from "@/lib/finance";
import { buy, tx } from "./helpers";

const noted = (t: FinanceTransaction, note: string | null = null) => ({ ...t, note });
const usd = { currency: "USD", fxRate: "0.9" };
const dividend = (date: string, assetId: string, amount: string, rate: string | null, extra: Partial<FinanceTransaction> = {}) =>
  noted(
    tx("DIVIDEND", date, { assetId, amount, ...usd, ...extra }),
    rate && `AAA(US0000000010) Cash Dividend USD ${rate} per Share (Ordinary Dividend)`,
  );

describe("Dividendai", () => {
  it("išmoką už akciją ima iš IBKR aprašymo, o be jo – iš turėto kiekio", () => {
    const [a, b] = listDividends([
      noted(buy("2025-01-02", "a", "100", "10", usd)),
      dividend("2025-03-10", "a", "50", "0.5", { tax: "7.5" }),
      noted(buy("2025-05-02", "a", "100", "10", usd)),
      dividend("2025-06-10", "a", "120", null),
    ]);
    expect([a!.perShare, a!.shares, a!.grossBase, a!.taxBase, a!.netBase].map(String)).toEqual(["0.5", "100", "45", "6.75", "38.25"]);
    expect([b!.perShare, b!.shares].map(String)).toEqual(["0.6", "200"]);
  });

  it("tą pačią dieną sudėjus paprastą ir papildomą dividendą, akcijų skaičiaus neišpučia", () => {
    const [payment] = listDividends([
      noted(buy("2025-01-02", "a", "100", "10", usd)),
      dividend("2025-03-10", "a", "150", "0.5"),
    ]);
    expect([payment!.perShare, payment!.shares].map(String)).toEqual(["1.5", "100"]);
  });

  it("metų sumose atskirai rodo išskaitytą ir vėliau grąžintą mokestį", () => {
    const transactions = [
      noted(buy("2024-01-02", "a", "100", "10", usd)),
      dividend("2024-03-10", "a", "100", "1", { tax: "15" }),
      dividend("2025-06-10", "a", "120", "1.2", { tax: "18" }),
      noted(tx("ADJUSTMENT", "2025-01-01", { amount: "10", ...usd }), "AAA(US0000000010) Cash Dividend USD 1 per Share - US Tax (už 2024-03-10)"),
      noted(tx("FEE", "2025-07-07", { amount: "2", ...usd }), "Withholding @ 20% on Credit Interest for Jun-2025"),
    ];
    const corrections = listTaxCorrections(transactions);
    expect(corrections).toHaveLength(1);
    const years = calculateDividendYears(listDividends(transactions), corrections);
    expect(years.map((y) => [y.year, y.gross, y.withheld, y.corrected, y.net, y.growth].map(String))).toEqual([
      ["2025", "108", "16.2", "9", "100.8", "20"],
      ["2024", "90", "13.5", "0", "76.5", "null"],
    ]);
  });

  it("metų augimo nerodo, kai ankstesni metai nepilni", () => {
    const payments = listDividends([
      noted(buy("2024-01-02", "a", "100", "10", usd)),
      dividend("2024-09-10", "a", "100", "1"),
      dividend("2025-09-10", "a", "110", "1.1"),
      dividend("2026-09-10", "a", "121", "1.21"),
    ]);
    expect(calculateDividendYears(payments, []).map((y) => String(y.growth))).toEqual(["10", "null", "null"]);
  });

  it("pajamų pokytį išskaido be likučio", () => {
    const payments = listDividends([
      noted(buy("2024-01-02", "a", "100", "10", usd)),
      dividend("2025-06-10", "a", "100", "1"),
      noted(buy("2025-08-02", "a", "100", "10", usd)),
      dividend("2026-06-10", "a", "240", "1.2", { fxRate: "0.95" }),
      noted(buy("2026-01-02", "b", "10", "10", usd)),
      dividend("2026-07-10", "b", "10", "1"),
    ]);
    const change = explainIncomeChange(payments, "2026-12-28");
    // 100 akcijų × 1 × 0,9 + nauja pozicija 9; 200 × 0,2 × 0,9; 240 × 0,05.
    expect([change.shares, change.rate, change.currency].map(String)).toEqual(["99", "36", "12"]);
    expect(sum([change.shares, change.rate, change.currency]).toString()).toBe(change.current.minus(change.previous).toString());
  });

  it("atpažįsta išmokų dažnumą, nors datos svyruoja", () => {
    expect(paymentsPerYear(["2026-08-07", "2026-09-04", "2026-10-07", "2026-10-23", "2026-11-27"])).toBe(12);
    expect(paymentsPerYear(["2025-12-30", "2026-03-31", "2026-06-30", "2026-09-30"])).toBe(4);
    expect(paymentsPerYear(["2025-12-30"])).toBeNull();
  });

  const analyse = (transactions: Parameters<typeof listDividends>[0], today = "2026-12-28") =>
    calculateDividendPositions({
      payments: listDividends(transactions),
      corrections: [],
      positions: [{ assetId: "a", symbol: "AAA", quantity: dec("100"), costBasis: dec("1000"), marketValue: dec("2000") }],
      baseCurrency: "EUR",
      rates: new Map([["USD", "0.9"]]),
      today,
    })[0]!;
  const start = noted(buy("2025-01-02", "a", "100", "10", usd));

  it("prognozuoja pagal naujausią išmoką, skaičiuoja YOC ir augimą", () => {
    const position = analyse([
      start,
      dividend("2025-12-15", "a", "50", "0.5", { tax: "7.5" }),
      dividend("2026-03-15", "a", "50", "0.5", { tax: "7.5" }),
      dividend("2026-06-15", "a", "50", "0.5", { tax: "7.5" }),
      dividend("2026-09-15", "a", "50", "0.5", { tax: "7.5" }),
      dividend("2026-12-15", "a", "60", "0.6", { tax: "9" }),
    ]);
    expect(position).toMatchObject({ perYear: 4, raises: 1, cuts: 0, isVariable: false });
    expect([position.annualPerShare, position.forwardGross, position.forwardNet, position.yieldOnCost, position.currentYield, position.rateGrowth].map(String))
      .toEqual(["2.4", "216", "183.6", "21.6", "10.8", "20"]);
    expect(position.expected.map((e) => e.date)).toEqual(["2027-03-15", "2027-06-15", "2027-09-15", "2027-12-15"]);
    expect(sum(position.expected.map((e) => e.grossBase)).toString()).toBe("216");
  });

  it("svyruojančiam dividendui ima vidurkį ir augimo neskelbia", () => {
    const rates = ["0.2", "0.3", "0.2", "0.3", "0.2", "0.3"];
    const position = analyse([start, ...rates.map((r, i) => dividend(`2026-0${i + 4}-05`, "a", dec(r).times(100).toString(), r))], "2026-09-20");
    expect(position).toMatchObject({ perYear: 12, isVariable: true, rateGrowth: null });
    expect(position.annualPerShare.toString()).toBe("3");
  });

  it("nutrūkusių išmokų į prognozę netraukia", () => {
    const position = analyse([start, dividend("2025-03-15", "a", "50", "0.5"), dividend("2025-06-15", "a", "50", "0.5")]);
    expect(position.annualPerShare.toString()).toBe("0");
    expect(position.expected).toEqual([]);
  });

  it("mėnesio pabaigos datos neperšoka į kitą mėnesį", () => {
    expect([addMonths("2026-08-31", 1), addMonths("2026-11-30", 3), addMonths("2024-02-29", -12)]).toEqual([
      "2026-09-30", "2027-02-28", "2023-02-28",
    ]);
  });

  it("gautus dividendus sudeda per visą laiką, atėmus mokestį ir pridėjus jo pataisas", () => {
    const transactions = [
      noted(buy("2024-01-02", "a", "100", "10", usd)),
      dividend("2024-03-10", "a", "100", "1", { tax: "15" }),
      dividend("2025-03-10", "a", "100", "1", { tax: "15" }),
      dividend("2025-03-10", "b", "10", "1"),
      noted(tx("ADJUSTMENT", "2025-01-01", { amount: "10", ...usd }), "AAA(US0000000010) Cash Dividend USD 1 per Share - US Tax (už 2024-03-10)"),
    ];
    const received = calculateReceivedDividends(listDividends(transactions), listTaxCorrections(transactions), [
      { id: "a", symbol: "AAA" }, { id: "b", symbol: "BBB" }, { id: "c", symbol: "CCC" },
    ]);
    // a: (85 + 85 + 10) × 0,9; b: 10 × 0,9; c dividendų nemokėjo.
    expect([...received].map(([id, value]) => [id, value.toString()])).toEqual([["a", "162"], ["b", "9"]]);
  });

  it("dividendai sumažina arba panaikina kainos kritimo nuostolį", () => {
    const base = { totalPurchased: dec("1000"), realizedPnL: dec("0") };
    const result = calculatePositionReturn({ ...base, unrealizedPnL: dec("-120") }, dec("150"))!;
    expect([result.value, result.percent].map(String)).toEqual(["30", "3"]);
    expect(calculatePositionReturn({ ...base, unrealizedPnL: dec("-120"), realizedPnL: dec("20") }, dec("50"))!.value.toString()).toBe("-50");
  });

  it("be rinkos vertės rezultato su dividendais nespėja", () => {
    expect(calculatePositionReturn({ totalPurchased: dec("1000"), realizedPnL: dec("0"), unrealizedPnL: null }, dec("150"))).toBeNull();
  });
});
