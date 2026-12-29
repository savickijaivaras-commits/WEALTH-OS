import { z } from "zod";
import { ASSET_TYPES, TRANSACTION_TYPES } from "@/lib/finance/types";
import { dec } from "@/lib/finance/decimal";
import { ACCOUNT_TYPES, LIABILITY_CATEGORIES, OTHER_ASSET_CATEGORIES, PENSION_PILLARS } from "@/lib/labels";
import {
  currency,
  decimal,
  FX_RULES,
  optionalDecimal,
  optionalId,
  optionalPastDate,
  optionalText,
  pastDate,
  QUANTITY_RULES,
  requiredId,
  requiredText,
} from "./fields";

export const accountSchema = z.object({
  name: requiredText(80),
  type: z.enum(ACCOUNT_TYPES),
  institution: optionalText(120),
  currency,
  trackCash: z.boolean(),
});

export const assetSchema = z
  .object({
    type: z.enum(ASSET_TYPES),
    symbol: requiredText(40).transform((s) => s.toUpperCase()),
    name: requiredText(160),
    currency,
    isin: optionalText(12)
      .transform((s) => s?.toUpperCase() ?? null)
      .refine((s) => s === null || /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(s), "ISIN sudaro 12 simbolių, pvz., IE00B4L5Y983"),
    pillar: z.enum(PENSION_PILLARS).nullish(),
    manager: optionalText(120),
  })
  .refine((v) => v.type !== "PENSION_FUND" || v.pillar, { path: ["pillar"], message: "Pasirinkite pakopą" });

export const cashBalanceSchema = z.object({
  accountId: requiredId,
  currency,
  balance: decimal({ min: "any" }),
  asOf: pastDate,
});

export const priceSchema = z.object({
  assetId: requiredId,
  price: decimal(),
  currency,
  priceDate: pastDate,
});

export const exchangeRateSchema = z.object({
  fromCurrency: currency,
  rate: decimal(FX_RULES),
  rateDate: pastDate,
});

export const otherAssetSchema = z.object({
  name: requiredText(120),
  category: z.enum(OTHER_ASSET_CATEGORIES),
  value: decimal(),
  currency,
  valuedAt: pastDate,
  purchaseCost: optionalDecimal(),
  purchasedAt: optionalPastDate,
  note: optionalText(500),
});

export const liabilitySchema = z.object({
  name: requiredText(120),
  category: z.enum(LIABILITY_CATEGORIES),
  balance: decimal(),
  currency,
  interestRate: optionalDecimal({ integer: 3, scale: 4 }),
  asOf: pastDate,
});

export const settingsSchema = z.object({
  fullName: requiredText(120),
  workspaceName: requiredText(80),
  baseCurrency: currency,
});

/**
 * Operacija. Rezultate palikti tik tie laukai, kurie galioja operacijos tipui,
 * todėl jis tiksliai atitinka transactions_shape apribojimą duomenų bazėje.
 */
export const transactionSchema = z
  .object({
    type: z.enum(TRANSACTION_TYPES),
    tradeDate: pastDate,
    accountId: requiredId,
    assetId: optionalId,
    quantity: optionalDecimal({ ...QUANTITY_RULES, min: "any" }),
    price: optionalDecimal(),
    amount: optionalDecimal({ min: "any" }),
    currency,
    fee: optionalDecimal(),
    tax: optionalDecimal(),
    /** null – kursą parinks serveris iš exchange_rates arba paprašys įvesti. */
    fxRate: optionalDecimal(FX_RULES),
    note: optionalText(500),
  })
  .transform((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const isTrade = v.type === "BUY" || v.type === "SELL";
    const needsAsset = isTrade || v.type === "DIVIDEND";
    const cashOnly = v.type === "DEPOSIT" || v.type === "WITHDRAWAL";
    const assetId = cashOnly ? null : v.assetId;
    const adjustsAsset = v.type === "ADJUSTMENT" && assetId !== null;

    if (needsAsset && !assetId) issue("assetId", "Pasirinkite turtą");

    if (isTrade) {
      if (!v.quantity || !dec(v.quantity).gt(0)) issue("quantity", "Kiekis turi būti didesnis už 0");
      if (v.price === null) issue("price", "Įveskite kainą");
    } else if (adjustsAsset) {
      if (!v.quantity || dec(v.quantity).isZero()) issue("quantity", "Įveskite kiekio pokytį (gali būti neigiamas)");
    } else if (v.type === "ADJUSTMENT") {
      if (!v.amount || dec(v.amount).isZero()) issue("amount", "Įveskite sumos pokytį (gali būti neigiamas)");
    } else if (!v.amount || !dec(v.amount).gt(0)) {
      issue("amount", "Suma turi būti didesnė už 0");
    }

    const fee = v.type === "FEE" || v.type === "ADJUSTMENT" ? "0" : (v.fee ?? "0");
    const tax = v.type === "DIVIDEND" ? (v.tax ?? "0") : "0";
    if (v.type === "DIVIDEND" && v.amount && dec(fee).plus(dec(tax)).gt(dec(v.amount))) {
      issue("tax", "Mokesčiai negali viršyti dividendų sumos");
    }

    return {
      ...v,
      assetId,
      quantity: isTrade || adjustsAsset ? v.quantity : null,
      price: isTrade ? v.price : null,
      amount: isTrade ? null : v.amount,
      fee,
      tax,
    };
  });

export type TransactionInput = z.output<typeof transactionSchema>;
