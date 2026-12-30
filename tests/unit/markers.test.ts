import { describe, expect, it } from "vitest";
import { clusterMarkers, interpolate, listMarkers, type OperationMarker } from "@/lib/finance";
import { buy, sell, tx } from "./helpers";

const assets = [{ id: "a", symbol: "AAPL", type: "STOCK" as const }, { id: "b", symbol: "BTC", type: "BITCOIN" as const }];
const at = (date: string, kind: OperationMarker["kind"] = "BUY"): OperationMarker =>
  ({ date, kind, name: "AAPL", amount: 1, classKey: "STOCK" });
const dayToX = (date: string) => Number(date.slice(8));

describe("listMarkers", () => {
  it("sumas pateikia bazine valiuta su komisiniais ir mokesčiais", () => {
    const markers = listMarkers([
      buy("2026-01-05", "a", "2", "100", { currency: "USD", fxRate: "0.9", fee: "1" }),
      sell("2026-01-06", "b", "1", "50", { fee: "2" }),
      tx("DIVIDEND", "2026-01-07", { assetId: "a", amount: "20", tax: "3" }),
      tx("DEPOSIT", "2026-01-02", { amount: "500" }),
    ], assets);
    expect(markers.map((m) => [m.kind, m.name, m.amount, m.classKey])).toEqual([
      ["BUY", "AAPL", 180.9, "STOCK"],
      ["SELL", "BTC", 48, "BITCOIN"],
      ["DIVIDEND", "AAPL", 17, "STOCK"],
      ["DEPOSIT", "", 500, "CASH"],
    ]);
  });

  it("mokesčių ir korekcijų nežymi", () => {
    expect(listMarkers([
      tx("FEE", "2026-01-05", { amount: "5" }),
      tx("ADJUSTMENT", "2026-01-05", { assetId: "a", quantity: "1" }),
    ], assets)).toEqual([]);
  });
});

describe("clusterMarkers", () => {
  it("sujungia tik artimas tos pačios rūšies žymas", () => {
    const clusters = clusterMarkers([at("2026-01-20"), at("2026-01-01"), at("2026-01-03"), at("2026-01-02", "SELL")], dayToX, 10);
    expect(clusters.map((c) => [c.kind, c.x, c.markers.length])).toEqual([["BUY", 2, 2], ["SELL", 2, 1], ["BUY", 20, 1]]);
  });

  it("ilga tankių operacijų eilė nesusilieja į vieną žymą", () => {
    const days = Array.from({ length: 28 }, (_, i) => at(`2026-01-${String(i + 1).padStart(2, "0")}`));
    expect(clusterMarkers(days, dayToX, 10).map((c) => c.markers.length)).toEqual([10, 10, 8]);
  });
});

it("interpolate: aukštis tarp taškų, o už kraštų – artimiausio taško", () => {
  const line = [{ time: 10, value: 100 }, { time: 20, value: 200 }];
  expect([5, 10, 15, 20, 30].map((t) => interpolate(line, t))).toEqual([100, 100, 150, 200, 200]);
});
