import type { FormValues } from "@/components/forms/record-form";
import type { Account, Asset, TransactionRow } from "./queries";

export const accountOptions = (accounts: readonly Account[]) => accounts.map((a) => ({ value: a.id, label: a.name }));

export const assetOptions = (assets: readonly Asset[]) =>
  assets.map((a) => ({ value: a.id, label: `${a.symbol} – ${a.name}`, currency: a.currency }));

/** Nereikšminiai nuliai („1.50000000") formoje tik trukdytų. */
export const trimNumeric = (value: string | null) =>
  value === null ? "" : value.includes(".") ? value.replace(/\.?0+$/, "") : value;

export const transactionFormValues = (t: TransactionRow): FormValues => ({
  type: t.type,
  tradeDate: t.trade_date,
  accountId: t.account_id,
  assetId: t.asset_id ?? "",
  quantity: trimNumeric(t.quantity),
  price: trimNumeric(t.price),
  amount: trimNumeric(t.amount),
  currency: t.currency,
  fee: trimNumeric(t.fee),
  tax: trimNumeric(t.tax),
  fxRate: trimNumeric(t.fx_rate),
  note: t.note ?? "",
});
