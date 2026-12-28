import { describe, expect, it, vi } from "vitest";
import { parseTransactionsCsv, type CsvContext } from "@/lib/csv/parse";
import { compareCash, compareWithStored } from "@/lib/csv/reconcile";
import { getEcbHistory } from "@/lib/market-data/ecb";
import { adjustmentOf, buy, sell, tx } from "./helpers";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const context: CsvContext = {
  accounts: [{ id: ACCOUNT, name: "IBKR", track_cash: true }],
  assets: [],
  defaultAccountId: ACCOUNT,
};

/** Išgalvota ataskaita, atkartojanti tikrą „Activity Statement“ struktūrą. */
const STATEMENT = `\ufeffStatement,Header,Field Name,Field Value
Statement,Data,Title,Activity Statement
Statement,Data,Period,"January 1, 2025 - December 31, 2025"
Account Information,Header,Field Name,Field Value
Account Information,Data,Base Currency,EUR
Mark-to-Market Performance Summary,Header,Asset Category,Symbol,Prior Quantity,Current Quantity
Mark-to-Market Performance Summary,Data,Stocks,AAA,10,4
Mark-to-Market Performance Summary,Data,Stocks,BBB,0,"1,005"
Mark-to-Market Performance Summary,Data,Total,,,
Mark-to-Market Performance Summary,Data,Forex,USD,0,82.48
Cash Report,Header,Currency Summary,Currency,Total,Securities,Futures,
Cash Report,Data,Starting Cash,Base Currency Summary,50,50,0,
Cash Report,Data,Starting Cash,EUR,50,50,0,
Cash Report,Data,Ending Cash,EUR,950,950,0,
Cash Report,Data,Ending Cash,USD,82.48,82.48,0,
Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value
Open Positions,Data,Summary,Stocks,USD,AAA,4,1,10,40,13,52
Open Positions,Data,Summary,Stocks,USD,BBB,"1,005",1,1,1062,1.5,1507.5
Open Positions,Total,,Stocks,USD,,,,,1102,,1559.5
Forex Balances,Header,Asset Category,Currency,Description,Quantity,Cost Price,Cost Basis in EUR,Close Price
Forex Balances,Data,Forex,EUR,EUR,950,0,-950,1
Forex Balances,Data,Forex,EUR,USD,82.48,0.9,-74,0.95
Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee
Trades,Data,Order,Stocks,USD,AAA,"2025-03-03, 10:00:00",-6,12,12,72,-1
Trades,SubTotal,,Stocks,USD,AAA,,-6,,,72,-1
Trades,Data,Order,Stocks,USD,BBB,"2025-03-04, 10:00:00","1,000",1.01,1,-1010,-2
Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,,Proceeds,Comm in EUR
Trades,Data,Order,Forex,USD,EUR.USD,"2025-03-04, 10:00:00",-900,1.1,,990,0
Trades,Data,Order,Forex,USD,EUR.USD,"2025-03-04, 17:00:00",-20,1.1,,22,0
Trades,Data,Order,Forex,USD,EUR.USD,"2025-03-04, 17:00:00",20,1.1,,-22,0
Transfers,Header,Asset Category,Currency,Symbol,Date,Type,Direction,Xfer Company,Xfer Account,Qty,Xfer Price,Market Value,Realized P/L,Cash Amount,Code
Transfers,Data,Stocks,USD,BBB,2025-02-01,Inter-Company,In,--,U1,5,--,60.00,0.00,0.00,
Transfers,Data,Total,,,,,,,,,,60,0,0,
Deposits & Withdrawals,Header,Currency,Settle Date,Description,Amount
Deposits & Withdrawals,Data,EUR,2025-02-01,Electronic Fund Transfer,"1,800"
Deposits & Withdrawals,Data,Total,,,1800
Dividends,Header,Currency,Date,Description,Amount
Dividends,Data,USD,2025-06-02,AAA(US0000000010) Cash Dividend USD 1 per Share (Ordinary Dividend),10
Dividends,Data,Total,,,10
Withholding Tax,Header,Currency,Date,Description,Amount,Code
Withholding Tax,Data,USD,2024-12-02,AAA(US0000000010) Cash Dividend USD 1 per Share - US Tax,1.5,
Withholding Tax,Data,USD,2024-12-02,AAA(US0000000010) Cash Dividend USD 1 per Share - US Tax,-0.5,
Withholding Tax,Data,USD,2025-06-02,AAA(US0000000010) Cash Dividend USD 1 per Share - US Tax,-1.5,
Withholding Tax,Data,USD,2025-07-03,Withholding @ 20% on Credit Interest for Jun-2025,-0.5,
Withholding Tax,Data,Total,,,-1,
Interest,Header,Currency,Date,Description,Amount
Interest,Data,USD,2025-07-03,USD Credit Interest for Jun-2025,2.5
Interest,Data,Total,,,2.5
Fees,Header,Subtitle,Currency,Date,Description,Amount
Fees,Data,Other Fees,USD,2025-08-01,REFERRER CREDIT,21.98
Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Underlying,Listing Exch,Multiplier,Type,Code
Financial Instrument Information,Data,Stocks,AAA,"AAA, INC",1,US0000000010,AAA,NYSE,1,COMMON,
Financial Instrument Information,Data,Stocks,BBB,BBB UCITS ETF,2,IE0000000020,BBB,LSEETF,1,ETF,
`;

const parse = (text = STATEMENT, extra: Partial<CsvContext> = {}) => parseTransactionsCsv(text, { ...context, ...extra });

describe("IBKR ataskaita", () => {
  it("atpažįsta originalų failą ir paaiškina visą likučių pokytį", () => {
    const { errors, rows, statement } = parse();
    expect(errors).toEqual([]);
    expect(statement).toMatchObject({ start: "2025-01-01", end: "2025-12-31", baseCurrency: "EUR" });
    expect(statement!.prices).toEqual([
      { symbol: "AAA", price: "13", currency: "USD" },
      { symbol: "BBB", price: "1.5", currency: "USD" },
    ]);
    expect(statement!.rates).toEqual([{ currency: "USD", rate: "0.95" }]);
    expect(new Set(rows.map((r) => r.line)).size).toBe(rows.length);
  });

  it("sukuria turtą su tipu, pavadinimu ir ISIN", () => {
    expect(parse().newAssets).toEqual([
      { type: "STOCK", symbol: "AAA", name: "AAA, INC", currency: "USD", isin: "US0000000010" },
      { type: "ETF", symbol: "BBB", name: "BBB UCITS ETF", currency: "USD", isin: "IE0000000020" },
    ]);
  });

  it("valiutos keitimo, palūkanų ir grąžinimų nelaiko įmokomis", () => {
    const inputs = parse().rows.map((r) => r.input);
    expect(inputs.filter((t) => t.type === "DEPOSIT").map((t) => t.amount)).toEqual(["1800"]);
    expect(inputs.filter((t) => t.type === "WITHDRAWAL")).toEqual([]);
    expect(inputs.filter((t) => t.note === "Valiutos keitimas").map((t) => [t.type, t.currency, t.amount])).toEqual([
      ["ADJUSTMENT", "EUR", "-900"],
      ["ADJUSTMENT", "USD", "990"],
    ]);
    expect(inputs.find((t) => t.note?.includes("Credit Interest for Jun") && t.type === "ADJUSTMENT")?.amount).toBe("2.5");
  });

  it("sujungia dividendą su mokesčiu, o ankstesnių metų mokesčio pataisą priskiria laikotarpio pradžiai", () => {
    const inputs = parse().rows.map((r) => r.input);
    expect(inputs.filter((t) => t.type === "DIVIDEND")).toMatchObject([{ tradeDate: "2025-06-02", amount: "10", tax: "1.5" }]);
    expect(inputs.find((t) => t.note?.endsWith("(už 2024-12-02)"))).toMatchObject({ type: "ADJUSTMENT", tradeDate: "2025-01-01", amount: "1" });
  });

  it("perkeltoms akcijoms palieka tikrąją savikainą", () => {
    const moved = parse().rows.find((r) => r.input.note?.startsWith("Perkelta"));
    expect(moved).toMatchObject({ symbol: "BBB", input: { type: "ADJUSTMENT", quantity: "5", amount: "50" } });
  });

  it("atmeta failą, kurio operacijos nepaaiškina likučių", () => {
    expect(parse(STATEMENT.replace("REFERRER CREDIT,21.98", "REFERRER CREDIT,20")).errors[0]?.message).toMatch(/^USD: .*neatpažįsta/);
    expect(parse(STATEMENT.replace(/^Transfers,Data,Stocks.*\n/m, "")).errors[0]?.message).toMatch(/^BBB: /);
  });

  it("paprašo sąskaitos ir pilnos ataskaitos", () => {
    expect(parse(STATEMENT, { defaultAccountId: null }).errors[0]?.message).toMatch(/Pasirinkite sąskaitą/);
    expect(parse(STATEMENT.replace(/^Cash Report.*\n/gm, "")).errors[0]?.message).toMatch(/Cash Report/);
  });
});

describe("Ataskaitos sutikrinimas su programa", () => {
  const statement = parse().statement!;
  const symbols = new Map([["a", "AAA"], ["b", "BBB"]]);
  const stored = (t: ReturnType<typeof tx>, importKey: string | null = null) => ({ ...t, importKey });

  it("sustabdo importą, kai trūksta ankstesnio laikotarpio", () => {
    expect(compareWithStored(statement, [], symbols, new Set()).gap).toMatch(/baigiasi 2024-12-31.*AAA: programoje 0, IBKR 10/);
    const history = [stored(buy("2024-05-01", "a", "10", "10"))];
    expect(compareWithStored(statement, history, symbols, new Set()).gap).toBeNull();
  });

  it("randa pakeistinas to paties laikotarpio operacijas; pardavimai pirmi", () => {
    const old = buy("2025-03-01", "a", "1", "1");
    const oldSale = sell("2025-03-02", "a", "1", "1");
    const same = tx("DEPOSIT", "2025-02-01", { amount: "1800" });
    const result = compareWithStored(
      statement,
      [stored(buy("2024-05-01", "a", "10", "10")), stored(old), stored(oldSale), stored(same, "k1"), stored(buy("2026-01-01", "a", "1", "1"))],
      symbols,
      new Set(["k1"]),
    );
    expect(result.outdatedIds).toEqual([oldSale.id, old.id]);
  });

  it("parodo pinigų skirtumą laikotarpio pabaigoje", () => {
    const own = [
      tx("DEPOSIT", "2025-02-01", { amount: "950" }),
      adjustmentOf("2025-03-01", "80", "USD"),
      tx("DEPOSIT", "2026-02-01", { amount: "5" }),
    ];
    const differences = compareCash(statement, "broker", own, []);
    expect(differences.map((d) => [d.currency, d.actual.toString(), d.expected.toString()])).toEqual([["USD", "80", "82.48"]]);
  });
});

describe("ECB kursų istorija", () => {
  it("savaitgaliui parenka paskutinį paskelbtą kursą, per senų nespėja", async () => {
    const csv = "KEY,CURRENCY,TIME_PERIOD,OBS_VALUE\nk,USD,2026-01-02,1.25\nk,USD,2026-01-05,1.6\n";
    const fetchText = vi.fn(async () => csv);
    const rates = await getEcbHistory(
      fetchText,
      [{ currency: "USD", date: "2026-01-04" }, { currency: "USD", date: "2026-01-05" }, { currency: "USD", date: "2026-01-20" }],
      "EUR",
    );
    expect(Object.fromEntries(rates)).toEqual({ "USD|2026-01-04": "0.8", "USD|2026-01-05": "0.625" });
    expect(fetchText).toHaveBeenCalledWith(expect.stringContaining("startPeriod=2025-12-28&endPeriod=2026-01-20"), expect.anything());
  });
});
