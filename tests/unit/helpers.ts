import type { FinanceTransaction, TransactionType } from "@/lib/finance";

let seq = 0;

export function tx(
  type: TransactionType,
  tradeDate: string,
  fields: Partial<FinanceTransaction> = {},
): FinanceTransaction {
  seq += 1;
  return {
    id: `t${seq}`,
    seq,
    type,
    tradeDate,
    accountId: "broker",
    assetId: null,
    quantity: null,
    price: null,
    amount: null,
    currency: "EUR",
    fee: "0",
    tax: "0",
    fxRate: "1",
    ...fields,
  };
}

export const buy = (date: string, assetId: string, quantity: string, price: string, extra: Partial<FinanceTransaction> = {}) =>
  tx("BUY", date, { assetId, quantity, price, ...extra });

export const sell = (date: string, assetId: string, quantity: string, price: string, extra: Partial<FinanceTransaction> = {}) =>
  tx("SELL", date, { assetId, quantity, price, ...extra });

export const adjustmentOf = (date: string, amount: string, currency: string) => tx("ADJUSTMENT", date, { amount, currency });
