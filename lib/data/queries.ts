import "server-only";
import { z } from "zod";
import {
  ASSET_TYPES,
  buildPortfolioSummary,
  TRANSACTION_TYPES,
  type FinanceTransaction,
  type QuotedPrice,
} from "@/lib/finance";
import { ACCOUNT_TYPES, isPlatform, LIABILITY_CATEGORIES, OTHER_ASSET_CATEGORIES, PENSION_PILLARS } from "@/lib/labels";
import type { Session } from "@/lib/session";

/**
 * NUMERIC stulpeliai skaitomi kaip ::text. Kitaip JSON skaičiai JavaScript'e
 * virstų dvejetainiais float ir prarastų tikslumą.
 */
const numeric = z.string();

const accountRow = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(ACCOUNT_TYPES),
  institution: z.string().nullable(),
  currency: z.string(),
  track_cash: z.boolean(),
});
const pension = z.object({ pillar: z.enum(PENSION_PILLARS), manager: z.string().nullable() });
const assetRow = z.object({
  id: z.string(),
  type: z.enum(ASSET_TYPES),
  symbol: z.string(),
  name: z.string(),
  currency: z.string(),
  isin: z.string().nullable(),
  pension_positions: z.union([pension, z.array(pension).transform((rows) => rows[0] ?? null)]).nullable(),
});
const transactionRow = z.object({
  id: z.string(),
  seq: z.number(),
  account_id: z.string(),
  asset_id: z.string().nullable(),
  type: z.enum(TRANSACTION_TYPES),
  trade_date: z.string(),
  quantity: numeric.nullable(),
  price: numeric.nullable(),
  amount: numeric.nullable(),
  currency: z.string(),
  fee: numeric,
  tax: numeric,
  fx_rate: numeric,
  note: z.string().nullable(),
  import_key: z.string().nullable(),
  updated_at: z.string(),
});
const priceRow = z.object({
  asset_id: z.string(),
  price: numeric,
  currency: z.string(),
  price_date: z.string(),
  source: z.string(),
});
const rateRow = z.object({ from_currency: z.string(), rate: numeric, rate_date: z.string(), source: z.string() });
const cashRow = z.object({
  id: z.string(),
  account_id: z.string(),
  currency: z.string(),
  balance: numeric,
  as_of: z.string(),
});
const otherAssetRow = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(OTHER_ASSET_CATEGORIES),
  value: numeric,
  currency: z.string(),
  valued_at: z.string(),
  purchase_cost: numeric.nullable(),
  purchased_at: z.string().nullable(),
  note: z.string().nullable(),
});
const otherAssetValueRow = z.object({
  other_asset_id: z.string(),
  value: numeric,
  currency: z.string(),
  value_date: z.string(),
});
const liabilityRow = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(LIABILITY_CATEGORIES),
  balance: numeric,
  currency: z.string(),
  interest_rate: numeric.nullable(),
  as_of: z.string(),
});
const snapshotRow = z.object({
  snapshot_date: z.string(),
  net_worth: numeric,
  total_return: numeric,
  portfolio_value: numeric,
  cash_value: numeric,
  bitcoin_value: numeric.nullable(),
  pension_value: numeric.nullable(),
  other_assets_value: numeric,
  liabilities_value: numeric,
  updated_at: z.string(),
});

const PAGE = 1000;
type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Supabase grąžina ne daugiau kaip 1000 eilučių, todėl skaitoma puslapiais, kol eilutės baigiasi. */
async function fetchAll<T>(row: z.ZodType<T>, page: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`Nepavyko įkelti duomenų: ${error.message}`);
    const batch = z.array(row).parse(data);
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
}

export const listAccounts = ({ supabase, workspace }: Session) =>
  fetchAll(accountRow, (from, to) =>
    supabase
      .from("accounts")
      .select("id, name, type, institution, currency, track_cash")
      .eq("workspace_id", workspace.id)
      .order("name")
      .order("id")
      .range(from, to),
  );

export const listAssets = ({ supabase, workspace }: Session) =>
  fetchAll(assetRow, (from, to) =>
    supabase
      .from("assets")
      .select("id, type, symbol, name, currency, isin, pension_positions(pillar, manager)")
      .eq("workspace_id", workspace.id)
      .order("symbol")
      .order("id")
      .range(from, to),
  );

export const listTransactions = ({ supabase, workspace }: Session) =>
  fetchAll(transactionRow, (from, to) =>
    supabase
      .from("transactions")
      .select(
        "id, seq, account_id, asset_id, type, trade_date, quantity::text, price::text, amount::text, currency, fee::text, tax::text, fx_rate::text, note, import_key, updated_at",
      )
      .eq("workspace_id", workspace.id)
      .order("trade_date", { ascending: false })
      .order("seq", { ascending: false })
      .range(from, to),
  );

export const listLatestPrices = ({ supabase, workspace }: Session) =>
  fetchAll(priceRow, (from, to) =>
    supabase
      .from("latest_asset_prices")
      .select("asset_id, price::text, currency, price_date, source")
      .eq("workspace_id", workspace.id)
      .order("asset_id")
      .range(from, to),
  );

export const listLatestRates = ({ supabase, workspace }: Session) =>
  fetchAll(rateRow, (from, to) =>
    supabase
      .from("latest_exchange_rates")
      .select("from_currency, rate::text, rate_date, source")
      .eq("workspace_id", workspace.id)
      .eq("to_currency", workspace.baseCurrency)
      .order("from_currency")
      .range(from, to),
  );

/** Visos iki nurodytos dienos įrašytos kainos, seniausios pirmos. */
export const listPriceHistory = ({ supabase, workspace }: Session, before: string) =>
  fetchAll(priceRow, (from, to) =>
    supabase
      .from("asset_prices")
      .select("asset_id, price::text, currency, price_date, source")
      .eq("workspace_id", workspace.id)
      .lt("price_date", before)
      .order("price_date")
      .order("asset_id")
      .range(from, to),
  );

export const listRateHistory = ({ supabase, workspace }: Session, before: string) =>
  fetchAll(rateRow, (from, to) =>
    supabase
      .from("exchange_rates")
      .select("from_currency, rate::text, rate_date, source")
      .eq("workspace_id", workspace.id)
      .eq("to_currency", workspace.baseCurrency)
      .lt("rate_date", before)
      .order("rate_date")
      .order("from_currency")
      .range(from, to),
  );

export const listCashBalances = ({ supabase, workspace }: Session) =>
  fetchAll(cashRow, (from, to) =>
    supabase
      .from("cash_balances")
      .select("id, account_id, currency, balance::text, as_of")
      .eq("workspace_id", workspace.id)
      .order("as_of", { ascending: false })
      .order("id")
      .range(from, to),
  );

export const listOtherAssets = ({ supabase, workspace }: Session) =>
  fetchAll(otherAssetRow, (from, to) =>
    supabase
      .from("other_assets")
      .select("id, name, category, value::text, currency, valued_at, purchase_cost::text, purchased_at, note")
      .eq("workspace_id", workspace.id)
      .order("name")
      .order("id")
      .range(from, to),
  );

/** Visi kito turto įvertinimai nuo seniausio. */
export const listOtherAssetValues = async ({ supabase, workspace }: Session) =>
  (
    await fetchAll(otherAssetValueRow, (from, to) =>
      supabase
        .from("other_asset_values")
        .select("other_asset_id, value::text, currency, value_date")
        .eq("workspace_id", workspace.id)
        .order("value_date")
        .order("id")
        .range(from, to),
    )
  ).map((v) => ({ assetId: v.other_asset_id, value: v.value, currency: v.currency, date: v.value_date }));

export const listLiabilities = ({ supabase, workspace }: Session) =>
  fetchAll(liabilityRow, (from, to) =>
    supabase
      .from("liabilities")
      .select("id, name, category, balance::text, currency, interest_rate::text, as_of")
      .eq("workspace_id", workspace.id)
      .order("name")
      .order("id")
      .range(from, to),
  );

export const listSnapshots = ({ supabase, workspace }: Session) =>
  fetchAll(snapshotRow, (from, to) =>
    supabase
      .from("portfolio_snapshots")
      .select(
        "snapshot_date, net_worth::text, total_return::text, portfolio_value::text, cash_value::text, bitcoin_value::text, pension_value::text, other_assets_value::text, liabilities_value::text, updated_at",
      )
      .eq("workspace_id", workspace.id)
      .order("snapshot_date")
      .range(from, to),
  );

export type Account = z.output<typeof accountRow>;
export type Asset = z.output<typeof assetRow>;
export type TransactionRow = z.output<typeof transactionRow>;

export const toFinanceTransaction = (t: TransactionRow): FinanceTransaction => ({
  id: t.id,
  seq: t.seq,
  accountId: t.account_id,
  assetId: t.asset_id,
  type: t.type,
  tradeDate: t.trade_date,
  quantity: t.quantity,
  price: t.price,
  amount: t.amount,
  currency: t.currency,
  fee: t.fee,
  tax: t.tax,
  fxRate: t.fx_rate,
  note: t.note,
});

/** Visi workspace duomenys ir iš jų apskaičiuota suvestinė. */
export async function loadPortfolio(session: Session) {
  const [accounts, assets, transactions, prices, rates, cashBalances, otherAssets, liabilities] = await Promise.all([
    listAccounts(session),
    listAssets(session),
    listTransactions(session),
    listLatestPrices(session),
    listLatestRates(session),
    listCashBalances(session),
    listOtherAssets(session),
    listLiabilities(session),
  ]);

  const quotes = new Map<string, QuotedPrice>(
    prices.map((p) => [p.asset_id, { price: p.price, currency: p.currency, date: p.price_date, source: p.source }]),
  );
  const summary = buildPortfolioSummary({
    baseCurrency: session.workspace.baseCurrency,
    accounts: accounts.map((a) => ({ id: a.id, trackCash: a.track_cash, isPlatform: isPlatform(a) })),
    assets,
    transactions: transactions.map(toFinanceTransaction),
    quotes,
    rates: new Map(rates.map((r) => [r.from_currency, r.rate])),
    cashBalances: cashBalances.map((c) => ({
      accountId: c.account_id,
      currency: c.currency,
      balance: c.balance,
      asOf: c.as_of,
    })),
    otherAssets,
    liabilities: liabilities.map((l) => ({ value: l.balance, currency: l.currency })),
  });

  return { accounts, assets, transactions, rates, cashBalances, otherAssets, liabilities, quotes, summary };
}
