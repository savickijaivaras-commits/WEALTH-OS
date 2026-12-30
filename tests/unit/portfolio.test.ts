import { describe, expect, it } from "vitest";
import {
  buildPortfolioSummary,
  calculateAssetAllocation,
  calculateCashBalances,
  calculateInvestedCapital,
  calculateNetWorth,
  calculatePortfolioValue,
  calculatePositions,
  calculateRealizedPnL,
  calculateTotalReturn,
  calculateUnrealizedPnL,
  cashByAccount,
  convertToBase,
  dec,
  filterByPeriod,
  parseDecimalInput,
  periodStart,
  resolvePrices,
  sum,
  type PortfolioInput,
  type QuotedPrice,
} from "@/lib/finance";
import { buy, sell, tx } from "./helpers";

const quote = (price: string, currency = "EUR", date = "2026-06-01"): QuotedPrice => ({
  price,
  currency,
  date,
  source: "MANUAL",
});

describe("valiutų konvertavimas", () => {
  it("bazinė valiuta nekeičiama, kita dauginama iš kurso", () => {
    const rates = new Map([["USD", "0.8"]]);
    expect(convertToBase("10", "EUR", "EUR", rates)!.toString()).toBe("10");
    expect(convertToBase("10", "USD", "EUR", rates)!.toString()).toBe("8");
  });
  it("be kurso grąžina null, o ne spėjimą", () => {
    expect(convertToBase("10", "GBP", "EUR", new Map())).toBeNull();
  });
});

describe("pelnas ir vertė", () => {
  const positions = calculatePositions([
    buy("2026-01-01", "A", "10", "100"),
    sell("2026-02-01", "A", "5", "120"),
    buy("2026-01-01", "B", "2", "50", { currency: "USD", fxRate: "0.9" }),
  ]);
  const valuation = {
    baseCurrency: "EUR",
    prices: new Map([["A", quote("90")], ["B", quote("80", "USD")]]),
    rates: new Map([["USD", "0.8"]]),
  };

  it("realizuotas ir nerealizuotas pelnas skaičiuojami atskirai", () => {
    expect(calculatePortfolioValue(positions, valuation).value.toString()).toBe("578"); // 450 + 128
    expect(calculateInvestedCapital(positions).toString()).toBe("590"); // 500 + 90
    expect(calculateUnrealizedPnL(positions, valuation).value.toString()).toBe("-12"); // −50 + 38
    expect(calculateRealizedPnL(positions).toString()).toBe("100");
  });

  it("pozicija be kainos ar kurso pažymima, o ne vertinama nuliu", () => {
    const noPrice = calculatePortfolioValue(positions, { ...valuation, prices: new Map([["A", quote("90")]]) });
    expect(noPrice.missing).toEqual([{ assetId: "B", reason: "PRICE" }]);
    expect(noPrice.value.toString()).toBe("450");
    const noRate = calculatePortfolioValue(positions, { ...valuation, rates: new Map() });
    expect(noRate.missing).toEqual([{ assetId: "B", reason: "FX_RATE" }]);
    expect(calculateUnrealizedPnL(positions, { ...valuation, rates: new Map() }).value.toString()).toBe("-50");
  });

  it("bendra grąža = nerealizuotas + realizuotas + dividendai + palūkanos ir premijos − mokesčiai", () => {
    const result = calculateTotalReturn({
      unrealizedPnL: dec("-12"),
      realizedPnL: dec("100"),
      dividends: dec("20"),
      otherIncome: dec("5"),
      fees: dec("13"),
      totalPurchased: dec("1000"),
    });
    expect(result.value.toString()).toBe("100");
    expect(result.percent!.toString()).toBe("10");
  });
});

describe("kainų parinkimas", () => {
  it("naudoja naujausią iš rankinės ir sandorio kainos", () => {
    const transactions = [buy("2026-05-01", "A", "1", "10"), buy("2026-07-01", "B", "1", "20")];
    const prices = resolvePrices(transactions, new Map([["A", quote("11")], ["B", quote("19")]]));
    expect(prices.get("A")).toMatchObject({ price: "11", source: "MANUAL" });
    expect(prices.get("B")).toMatchObject({ price: "20", source: "TRADE" });
  });
  it("po padalijimo sandorio kaina nebegalioja", () => {
    const prices = resolvePrices(
      [buy("2026-01-01", "A", "1", "10"), tx("ADJUSTMENT", "2026-02-01", { assetId: "A", quantity: "1" })],
      new Map(),
    );
    expect(prices.has("A")).toBe(false);
  });
});

describe("pinigų likučiai", () => {
  const accounts = [{ id: "broker", trackCash: true }, { id: "bank", trackCash: false }];

  it("suskaičiuoja visų tipų operacijų srautus", () => {
    const [balance] = calculateCashBalances(
      accounts,
      [
        tx("DEPOSIT", "2026-01-01", { amount: "1000", fee: "1" }),
        buy("2026-01-02", "A", "5", "100", { fee: "2" }),
        sell("2026-01-03", "A", "1", "110", { fee: "2" }),
        tx("DIVIDEND", "2026-01-04", { assetId: "A", amount: "20", tax: "3" }),
        tx("FEE", "2026-01-05", { amount: "4" }),
        tx("WITHDRAWAL", "2026-01-06", { amount: "100", fee: "1" }),
        tx("ADJUSTMENT", "2026-01-07", { amount: "-5" }),
        tx("ADJUSTMENT", "2026-01-07", { assetId: "A", quantity: "4", amount: "50" }),
      ],
      [],
    );
    // 999 − 502 + 108 + 17 − 4 − 101 − 5
    expect(balance!.balance.toString()).toBe("512");
  });

  it("rankinis likutis pakeičia ankstesnę istoriją, vėlesnės operacijos pridedamos", () => {
    const balances = calculateCashBalances(
      accounts,
      [tx("DEPOSIT", "2026-01-01", { amount: "1000" }), tx("DEPOSIT", "2026-03-01", { amount: "50" })],
      [
        { accountId: "broker", currency: "EUR", balance: "1", asOf: "2026-01-15" },
        { accountId: "broker", currency: "EUR", balance: "700", asOf: "2026-02-01" },
      ],
    );
    expect(balances[0]!.balance.toString()).toBe("750");
  });

  it("nesekamoje sąskaitoje operacijos likučio nekeičia", () => {
    const balances = calculateCashBalances(
      accounts,
      [buy("2026-01-01", "A", "1", "100", { accountId: "bank" })],
      [{ accountId: "bank", currency: "EUR", balance: "300", asOf: "2025-01-01" }],
    );
    expect(balances.map((b) => b.balance.toString())).toEqual(["300"]);
  });
});

describe("turto paskirstymas ir grynasis turtas", () => {
  it("procentai sudaro 100, tie patys raktai sujungiami, neigiami neįtraukiami", () => {
    const slices = calculateAssetAllocation([
      { key: "ETF", value: dec("50") },
      { key: "ETF", value: dec("25") },
      { key: "BITCOIN", value: dec("25") },
      { key: "CASH", value: dec("-10") },
    ]);
    expect(slices.map((s) => [s.key, s.percent.toString()])).toEqual([["ETF", "75"], ["BITCOIN", "25"]]);
    expect(sum(slices.map((s) => s.percent)).toString()).toBe("100");
    expect(calculateAssetAllocation([])).toEqual([]);
  });

  it("grynasis turtas atima įsipareigojimus", () => {
    expect(
      calculateNetWorth({
        portfolioValue: dec("1000"),
        cash: dec("200"),
        loans: dec("0"),
        otherAssets: dec("5000"),
        liabilities: dec("7000"),
      }).toString(),
    ).toBe("-800");
  });
});

describe("visa suvestinė", () => {
  const input: PortfolioInput = {
    baseCurrency: "EUR",
    accounts: [{ id: "broker", trackCash: true }],
    assets: [
      { id: "ETF1", type: "ETF" },
      { id: "BTC", type: "BITCOIN" },
      { id: "PF", type: "PENSION_FUND" },
    ],
    transactions: [
      tx("DEPOSIT", "2026-01-01", { amount: "10000" }),
      buy("2026-01-02", "ETF1", "10", "100"),
      buy("2026-01-02", "BTC", "0.1", "50000"),
      buy("2026-01-02", "PF", "1000", "1.5"),
    ],
    quotes: new Map([["ETF1", quote("110")], ["BTC", quote("60000")], ["PF", quote("1.6")]]),
    rates: new Map([["USD", "0.5"]]),
    cashBalances: [],
    otherAssets: [{ value: "1000", currency: "USD" }],
    liabilities: [{ value: "300", currency: "EUR" }],
  };

  it("sujungia visas dalis", () => {
    const s = buildPortfolioSummary(input);
    expect(s.portfolioValue.toString()).toBe("8700");
    expect(s.cash.toString()).toBe("2500");
    expect(s.netWorth.toString()).toBe("11400"); // 8700 + 2500 + 500 − 300
    expect(s.valueByType.BITCOIN.toString()).toBe("6000");
    expect(s.valueByType.PENSION_FUND.toString()).toBe("1600");
    expect(s.totalReturn.toString()).toBe("1200");
    expect(s.isComplete).toBe(true);
  });

  it("papildoma įmoka didina grynąjį turtą, bet ne pelną", () => {
    const before = buildPortfolioSummary(input);
    const after = buildPortfolioSummary({
      ...input,
      transactions: [...input.transactions, tx("DEPOSIT", "2026-05-01", { amount: "5000" })],
    });
    expect(after.netWorth.minus(before.netWorth).toString()).toBe("5000");
    expect(after.totalReturn.eq(before.totalReturn)).toBe(true);
    expect(after.investedCapital.eq(before.investedCapital)).toBe(true);
    expect(after.netContributions.toString()).toBe("15000");
  });

  it("palūkanos ir IBKR premija didina pelną, o kiti pinigų koregavimai – ne", () => {
    const cash = (amount: string, note: string | null, type: "ADJUSTMENT" | "FEE" = "ADJUSTMENT") =>
      tx(type, "2026-05-18", { amount, note, currency: "USD", fxRate: "0.5" });
    const before = buildPortfolioSummary(input);
    const after = buildPortfolioSummary({
      ...input,
      transactions: [
        ...input.transactions,
        cash("200", "REFERRER CREDIT"),
        cash("20", "USD Credit Interest for Apr-2026"),
        cash("4", "Withholding @ 20% on Credit Interest for Apr-2026", "FEE"),
        cash("2", "Withholding @ 20% on Credit Interest for Mar-2026"),
        cash("1000", "Valiutos keitimas"),
        cash("30", null),
      ],
    });
    expect(after.otherIncome.toString()).toBe("110");
    expect(after.totalReturn.minus(before.totalReturn).toString()).toBe("108"); // 110 − 2 mokesčio
    expect(after.netContributions.eq(before.netContributions)).toBe(true);
  });

  it("trūkstant kurso suvestinė pažymima nepilna", () => {
    const s = buildPortfolioSummary({ ...input, rates: new Map() });
    expect(s.isComplete).toBe(false);
    expect(s.missingCurrencies).toEqual(["USD"]);
  });
});

describe("laikotarpiai", () => {
  it("skaičiuoja kalendorinius mėnesius", () => {
    expect(periodStart("1M", "2026-03-31")).toBe("2026-02-28");
    expect(periodStart("1Y", "2026-01-15")).toBe("2025-01-15");
    expect(periodStart("ALL", "2026-01-15")).toBeNull();
    const points = [{ date: "2025-12-14" }, { date: "2025-12-15" }, { date: "2026-01-15" }];
    expect(filterByPeriod(points, "1M", "2026-01-15")).toHaveLength(2);
  });
});

describe("skaičių įvedimas", () => {
  it.each([
    ["1 234,56", "1234.56"],
    ["1.234,56", "1234.56"],
    ["1,234.56", "1234.56"],
    ["1,234,567.8", "1234567.8"],
    ["0,00000001", "0.00000001"],
    ["-5", "-5"],
  ])("%s → %s", (raw, expected) => expect(parseDecimalInput(raw)).toBe(expected));
  it.each(["", "abc", "1,2,3", "1.23.4", "1,23.456,7", "NaN", "1e5", "12,34.5"])("atmeta „%s“", (raw) =>
    expect(parseDecimalInput(raw)).toBeNull(),
  );
});

describe("cashByAccount", () => {
  const balance = (accountId: string, currency: string, amount: string) => ({ accountId, currency, balance: dec(amount) });

  it("sudeda sąskaitos valiutas, rikiuoja nuo didžiausios ir praleidžia nulines", () => {
    const result = cashByAccount(
      [balance("ibkr", "EUR", "100"), balance("ibkr", "USD", "200"), balance("home", "EUR", "2000"), balance("empty", "EUR", "0")],
      "EUR",
      new Map([["USD", "0.9"]]),
    );
    expect(result.map((r) => [r.accountId, r.value?.toString()])).toEqual([["home", "2000"], ["ibkr", "280"]]);
  });

  it("be kurso sumos nespėja, kad ir kokia būtų valiutų tvarka", () => {
    const eur = balance("ibkr", "EUR", "100");
    const usd = balance("ibkr", "USD", "200");
    for (const order of [[eur, usd], [usd, eur]]) {
      expect(cashByAccount(order, "EUR", new Map())).toEqual([{ accountId: "ibkr", value: null }]);
    }
  });
});
