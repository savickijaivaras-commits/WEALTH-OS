import { describe, expect, it } from "vitest";
import { addDays, isIsoDate, todayIso } from "@/lib/dates";
import { getMarketDataStatus } from "@/lib/market-data/registry";
import type { MarketDataProvider } from "@/lib/market-data/provider";
import { transactionSchema } from "@/lib/validations/finance";

const base = {
  tradeDate: "2026-01-01",
  accountId: "11111111-1111-4111-8111-111111111111",
  assetId: "33333333-3333-4333-8333-333333333333",
  quantity: "",
  price: "",
  amount: "",
  currency: "EUR",
  fee: "",
  tax: "",
  fxRate: "",
  note: "",
};
const parse = (values: object) => transactionSchema.safeParse({ ...base, ...values });
const errorPaths = (values: object) => parse(values).error?.issues.map((i) => i.path[0]);

describe("operacijos schema", () => {
  it("pašalina tipui nepriklausančius laukus", () => {
    expect(parse({ type: "DEPOSIT", amount: "10,5", quantity: "3", tax: "1" }).data).toMatchObject({
      assetId: null, quantity: null, price: null, amount: "10.5", fee: "0", tax: "0",
    });
  });
  it("reikalauja tipui būtinų laukų", () => {
    expect(errorPaths({ type: "BUY", assetId: "" })).toEqual(["assetId", "quantity", "price"]);
    expect(errorPaths({ type: "WITHDRAWAL", amount: "-5" })).toEqual(["amount"]);
    expect(errorPaths({ type: "DIVIDEND", amount: "5", tax: "6" })).toEqual(["tax"]);
    expect(errorPaths({ type: "ADJUSTMENT" })).toEqual(["quantity"]);
  });
  it("korekcija leidžia neigiamą pokytį", () => {
    expect(parse({ type: "ADJUSTMENT", quantity: "-2" }).data).toMatchObject({ quantity: "-2", amount: null });
    expect(parse({ type: "ADJUSTMENT", assetId: "", amount: "-2" }).data).toMatchObject({ amount: "-2", quantity: null });
  });
  it("atmeta daugiau skaitmenų, nei saugo duomenų bazė, užuot suapvalinus tyliai", () => {
    expect(errorPaths({ type: "BUY", quantity: "1", price: "0.123456789" })).toEqual(["price"]);
  });
});

describe("datos", () => {
  it("šiandiena skaičiuojama Vilniaus laiku", () => {
    expect(todayIso(new Date("2026-01-31T22:30:00Z"))).toBe("2026-02-01");
  });
  it("atpažįsta neegzistuojančias datas", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("kainų tiekėjo būsena", () => {
  const provider = (configured: boolean): MarketDataProvider => ({
    id: "x", label: "X", isConfigured: () => configured, getQuotes: async () => [],
  });
  it("skiria neprijungtą, blogai sukonfigūruotą ir paruoštą tiekėją", () => {
    expect(getMarketDataStatus("").state).toBe("MANUAL");
    expect(getMarketDataStatus("x").state).toBe("MISCONFIGURED");
    expect(getMarketDataStatus("x", [provider(false)]).state).toBe("MISCONFIGURED");
    expect(getMarketDataStatus("x", [provider(true)]).state).toBe("READY");
  });
});
