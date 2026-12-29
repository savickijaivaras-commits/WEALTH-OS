"use server";

import {
  accountSchema,
  cashBalanceSchema,
  exchangeRateSchema,
  liabilitySchema,
  otherAssetSchema,
  priceSchema,
} from "@/lib/validations/finance";
import { requireSession } from "@/lib/session";
import { deleteRow, saveRow } from "./helpers";

export async function saveAccount(id: string | null, input: unknown) {
  return saveRow({
    table: "accounts",
    id,
    schema: accountSchema,
    input,
    toRow: (v) => ({
      name: v.name,
      type: v.type,
      institution: v.institution,
      currency: v.currency,
      track_cash: v.trackCash,
    }),
  });
}

export async function saveCashBalance(id: string | null, input: unknown) {
  return saveRow({
    table: "cash_balances",
    id,
    schema: cashBalanceSchema,
    input,
    toRow: (v) => ({ account_id: v.accountId, currency: v.currency, balance: v.balance, as_of: v.asOf }),
    onConflict: "account_id,currency,as_of",
  });
}

export async function savePrice(_id: string | null, input: unknown) {
  return saveRow({
    table: "asset_prices",
    id: null,
    schema: priceSchema,
    input,
    toRow: (v) => ({
      asset_id: v.assetId,
      price: v.price,
      currency: v.currency,
      price_date: v.priceDate,
      source: "MANUAL",
    }),
    onConflict: "asset_id,price_date",
  });
}

export async function saveExchangeRate(_id: string | null, input: unknown) {
  const { workspace } = await requireSession();
  return saveRow({
    table: "exchange_rates",
    id: null,
    schema: exchangeRateSchema.refine((v) => v.fromCurrency !== workspace.baseCurrency, {
      path: ["fromCurrency"],
      message: "Bazinei valiutai kurso nereikia",
    }),
    input,
    toRow: (v) => ({
      from_currency: v.fromCurrency,
      to_currency: workspace.baseCurrency,
      rate: v.rate,
      rate_date: v.rateDate,
      source: "MANUAL",
    }),
    onConflict: "workspace_id,from_currency,to_currency,rate_date",
  });
}

export async function saveOtherAsset(id: string | null, input: unknown) {
  return saveRow({
    table: "other_assets",
    id,
    schema: otherAssetSchema,
    input,
    toRow: (v) => ({
      name: v.name,
      category: v.category,
      value: v.value,
      currency: v.currency,
      valued_at: v.valuedAt,
      purchase_cost: v.purchaseCost,
      purchased_at: v.purchasedAt,
      note: v.note,
    }),
  });
}

export async function saveLiability(id: string | null, input: unknown) {
  return saveRow({
    table: "liabilities",
    id,
    schema: liabilitySchema,
    input,
    toRow: (v) => ({
      name: v.name,
      category: v.category,
      balance: v.balance,
      currency: v.currency,
      interest_rate: v.interestRate,
      as_of: v.asOf,
    }),
  });
}

export async function deleteAccount(id: string) {
  return deleteRow("accounts", id);
}
export async function deleteAsset(id: string) {
  return deleteRow("assets", id);
}
export async function deleteTransaction(id: string) {
  return deleteRow("transactions", id);
}
export async function deleteCashBalance(id: string) {
  return deleteRow("cash_balances", id);
}
export async function deleteOtherAsset(id: string) {
  return deleteRow("other_assets", id);
}
export async function deleteLiability(id: string) {
  return deleteRow("liabilities", id);
}
