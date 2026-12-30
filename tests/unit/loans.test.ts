import { describe, expect, it } from "vitest";
import { parseTransactionsCsv, type CsvContext } from "@/lib/csv/parse";
import { buildPortfolioSummary, interestByProject, interestByYear, listLoanInterest, listMarkers, loansOn } from "@/lib/finance";
import { tx } from "./helpers";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const context: CsvContext = {
  accounts: [{ id: ACCOUNT, name: "Profitus", track_cash: true }],
  assets: [],
  defaultAccountId: ACCOUNT,
};
const HEAD = '\ufeff"Eil. nr.","Projekto nr.","Projekto pav.","Paskolos gavėjo pavadinimas",Data,"Metinė grąža","Padidintos palūkanos"\n';
const read = (rows: string, more: Partial<CsvContext> = {}) => parseTransactionsCsv(HEAD + rows, { ...context, ...more });

describe("Profitus palūkanų failas", () => {
  it("visa išmoka – „Metinė grąža“; padidintos palūkanos antrą kartą nepridedamos", () => {
    const { rows, errors } = read('1,P00000001-2,"Namas, Vilnius II","UAB X","2026-03-02 09:00:00",50.5,2.5\n2,P00000009,Kiemas,Y,"2025-12-01 23:59:59",10,0\n');
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.input.type, r.input.tradeDate, r.input.amount, r.input.currency, r.input.accountId, r.input.note])).toEqual([
      ["ADJUSTMENT", "2026-03-02", "50.5", "EUR", ACCOUNT, "Palūkanos: P00000001-2 Namas, Vilnius II"],
      ["ADJUSTMENT", "2025-12-01", "10", "EUR", ACCOUNT, "Palūkanos: P00000009 Kiemas"],
    ]);
  });

  it.each([
    ["be numerio", '1,,Namas,X,"2026-03-02 09:00:00",50,0\n'],
    ["bloga suma", '1,P00000001,Namas,X,"2026-03-02 09:00:00",abc,0\n'],
    ["nulinė suma", '1,P00000001,Namas,X,"2026-03-02 09:00:00",0,0\n'],
    ["dviprasmiška suma", '1,P00000001,Namas,X,"2026-03-02 09:00:00","1,234",0\n'],
    ["priedas didesnis už sumą", '1,P00000001,Namas,X,"2026-03-02 09:00:00",5,6\n'],
    ["bloga data", "1,P00000001,Namas,X,vakar,5,0\n"],
  ])("atmeta: %s", (_name, row) => {
    const result = read(row);
    expect(result.rows).toEqual([]);
    expect(result.errors).toHaveLength(1);
  });

  it("be pasirinktos sąskaitos neimportuoja", () => {
    expect(read('1,P00000001,Namas,X,"2026-03-02 09:00:00",5,0\n', { defaultAccountId: null }).errors[0]!.message).toMatch(/sąskaitą/);
  });
});

describe("platformos vertė", () => {
  const on = { accountId: "platform" };
  const transactions = [
    tx("DEPOSIT", "2025-01-07", { ...on, amount: "1000" }),
    tx("ADJUSTMENT", "2025-05-02", { ...on, amount: "30", note: "Palūkanos: P00000001-2 Namas" }),
    tx("ADJUSTMENT", "2026-05-02", { ...on, amount: "20", note: "Palūkanos: P00000001-2 Namas" }),
    tx("ADJUSTMENT", "2026-06-02", { ...on, amount: "5", note: "Palūkanos" }),
    tx("FEE", "2026-06-02", { ...on, amount: "2" }),
    tx("DEPOSIT", "2025-01-01", { amount: "500" }),
  ];
  const accounts = [{ id: "platform", trackCash: true, isPlatform: true }, { id: "broker", trackCash: true }];
  const ids = new Set(["platform"]);

  it("suvestinėje atskirta nuo pinigų, o palūkanos įeina į pelną", () => {
    const s = buildPortfolioSummary({
      baseCurrency: "EUR", accounts, assets: [], transactions, quotes: new Map(), rates: new Map(),
      cashBalances: [], otherAssets: [], liabilities: [],
    });
    expect([s.cash, s.loans, s.loansInvested, s.netWorth, s.otherIncome, s.totalReturn].map(String)).toEqual([
      "500", "1053", "1000", "1553", "55", "53",
    ]);
    expect(s.allocation.map((a) => a.key).sort()).toEqual(["CASH", "LOAN"]);
  });

  it("palūkanos pagal projektą ir metus", () => {
    const interest = listLoanInterest(transactions, ids);
    expect(interestByProject(interest).map((p) => [p.code, p.name, p.amount.toString(), p.payments, p.lastPaid])).toEqual([
      ["P00000001-2", "Namas", "50", 2, "2026-05-02"],
      [null, "", "5", 1, "2026-06-02"],
    ]);
    expect(interestByYear(interest).map((y) => [y.year, y.amount.toString()])).toEqual([["2026", "25"], ["2025", "30"]]);
    expect(listLoanInterest(transactions, new Set(["broker"]))).toEqual([]);
  });

  it("vertė praeities dieną skaičiuojama tik iš tuo metu buvusių operacijų", () => {
    const input = { baseCurrency: "EUR", platforms: [accounts[0]!], transactions, cashBalances: [], rates: new Map() };
    const at = (date: string) => { const r = loansOn(input, date); return [r.value?.toString(), r.invested.toString()]; };
    expect(at("2025-01-06")).toEqual(["0", "0"]);
    expect(at("2025-12-31")).toEqual(["1030", "1000"]);
  });

  it("grafikuose įmokos ir palūkanos žymimos prie platformų klasės", () => {
    expect(listMarkers(transactions, [], ids).map((m) => [m.kind, m.classKey])).toEqual([
      ["DEPOSIT", "LOAN"], ["INTEREST", "LOAN"], ["INTEREST", "LOAN"], ["INTEREST", "LOAN"], ["DEPOSIT", "CASH"],
    ]);
  });
});
