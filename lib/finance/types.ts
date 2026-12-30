import type { Decimal, DecimalInput } from "./decimal";

export const TRANSACTION_TYPES = [
  "BUY",
  "SELL",
  "DEPOSIT",
  "WITHDRAWAL",
  "DIVIDEND",
  "FEE",
  "ADJUSTMENT",
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const ASSET_TYPES = ["STOCK", "BITCOIN", "ETF", "CRYPTO", "PENSION_FUND"] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export interface FinanceTransaction {
  id: string;
  /** Įrašymo eilės numeris; lemia tvarką tos pačios dienos viduje. */
  seq: number;
  accountId: string;
  assetId: string | null;
  type: TransactionType;
  /** YYYY-MM-DD */
  tradeDate: string;
  quantity: DecimalInput | null;
  price: DecimalInput | null;
  amount: DecimalInput | null;
  currency: string;
  fee: DecimalInput;
  tax: DecimalInput;
  /** 1 operacijos valiutos vienetas = fxRate bazinės valiutos vienetų. */
  fxRate: DecimalInput;
  note?: string | null;
}

/** Visos sumos – bazine valiuta. */
export interface Position {
  assetId: string;
  quantity: Decimal;
  /** Likusių vienetų savikaina su pirkimo komisiniais. */
  costBasis: Decimal;
  averageCost: Decimal;
  /** Vidutinė savikaina pirkimo valiuta (palyginimui su brokeriu). null – pirkta skirtingomis valiutomis arba pozicija uždaryta. */
  averageCostLocal: { value: Decimal; currency: string } | null;
  realizedPnL: Decimal;
  /** Visų kada nors atliktų pirkimų suma. */
  totalPurchased: Decimal;
}

export interface QuotedPrice {
  price: DecimalInput;
  currency: string;
  date: string;
  /** MANUAL, duomenų tiekėjo id arba TRADE (paskutinio sandorio kaina). */
  source: string;
}

export interface Valuation {
  baseCurrency: string;
  prices: ReadonlyMap<string, QuotedPrice>;
  /** Valiuta → kiek bazinės valiutos vertas 1 jos vienetas. */
  rates: ReadonlyMap<string, DecimalInput>;
}
