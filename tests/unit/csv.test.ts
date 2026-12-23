import { describe, expect, it } from "vitest";
import { parseTransactionsCsv, type CsvContext } from "@/lib/csv/parse";

const context: CsvContext = {
  accounts: [
    { id: "11111111-1111-4111-8111-111111111111", name: "Brokeris", track_cash: true },
    { id: "22222222-2222-4222-8222-222222222222", name: "Bankas", track_cash: false },
  ],
  assets: [{ id: "33333333-3333-4333-8333-333333333333", symbol: "VWCE" }],
  defaultAccountId: null,
};
const parse = (text: string, extra: Partial<CsvContext> = {}) => parseTransactionsCsv(text, { ...context, ...extra });
const firstError = (text: string) => parse(text).errors[0]?.message;

describe("CSV importas", () => {
  it("nuskaito kableliais skirtą failą", () => {
    const { rows, errors } = parse(
      "date,type,account,symbol,quantity,price,amount,currency,fee\n2026-01-02,BUY,brokeris,vwce,2.5,110.4,,EUR,1\n2026-01-01,DEPOSIT,Brokeris,,,,500,EUR,\n",
    );
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ line: 2, symbol: "VWCE", input: { quantity: "2.5", price: "110.4", amount: null, fee: "1" } });
    expect(rows[1]).toMatchObject({ symbol: null, input: { type: "DEPOSIT", amount: "500", assetId: null } });
  });

  it("nuskaito lietuviškos „Excel“ versijos failą su BOM, kabliataškiais ir kableliais", () => {
    const { rows, errors } = parse("\ufeffdate;type;symbol;quantity;price;currency\n2026.01.02;Pirkimas;VWCE;1,234;1 110,40;EUR", {
      defaultAccountId: context.accounts[0]!.id,
    });
    expect(errors).toEqual([]);
    expect(rows[0]!.input).toMatchObject({ tradeDate: "2026-01-02", type: "BUY", quantity: "1.234", price: "1110.4" });
  });

  it("naują turtą siūlo sukurti vieną kartą", () => {
    const { newAssets, errors } = parse(
      "date,type,account,symbol,asset_type,asset_name,quantity,price,currency\n2026-01-01,BUY,Brokeris,BTC,BITCOIN,Bitcoin,0.1,90000,EUR\n2026-01-02,BUY,Brokeris,BTC,,,0.1,90000,EUR",
    );
    expect(errors).toEqual([]);
    expect(newAssets).toEqual([{ type: "BITCOIN", symbol: "BTC", name: "Bitcoin", currency: "EUR" }]);
  });

  it("nespėja dviprasmiškų skaičių", () => {
    expect(firstError('date,type,account,amount,currency\n2026-01-01,DEPOSIT,Brokeris,"1,234",EUR')).toMatch(/dviprasmiškas/);
  });

  it("aiškiai nurodo klaidas", () => {
    const head = "date,type,account,symbol,quantity,price,amount,currency\n";
    expect(firstError("date,type\n2026-01-01,BUY")).toMatch(/Trūksta stulpelių: currency/);
    expect(firstError(`${head}2026-02-30,DEPOSIT,Brokeris,,,,1,EUR`)).toMatch(/^date:/);
    expect(firstError(`${head}2999-01-01,DEPOSIT,Brokeris,,,,1,EUR`)).toMatch(/ateityje/);
    expect(firstError(`${head}2026-01-01,HOLD,Brokeris,,,,1,EUR`)).toMatch(/HOLD/);
    expect(firstError(`${head}2026-01-01,DEPOSIT,Nėra,,,,1,EUR`)).toMatch(/Nėra/);
    expect(firstError(`${head}2026-01-01,DEPOSIT,Bankas,,,,1,EUR`)).toMatch(/rankiniu būdu/);
    expect(firstError(`${head}2026-01-01,BUY,Brokeris,NEW,1,1,,EUR`)).toMatch(/NEW/);
    expect(firstError(`${head}2026-01-01,BUY,Brokeris,VWCE,-1,1,,EUR`)).toMatch(/^quantity:/);
  });
});
