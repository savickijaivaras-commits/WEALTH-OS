import { calculateCashBalances, type CashAccount, type CashBalance, type ManualCashBalance } from "./cash";
import { dec, sum, ZERO, type Decimal, type DecimalInput } from "./decimal";
import { convertToBase, type Rates } from "./fx";
import { loansInvested } from "./loans";
import {
  calculateAssetAllocation,
  calculateIncomeAndFees,
  calculateInvestedCapital,
  calculateNetContributions,
  calculateNetWorth,
  calculatePortfolioValue,
  calculateRealizedPnL,
  calculateTotalReturn,
  calculateUnrealizedPnL,
  type AllocationSlice,
  type MissingValuation,
} from "./portfolio";
import { calculatePositions } from "./positions";
import { resolvePrices } from "./prices";
import type { AssetType, FinanceTransaction, Position, QuotedPrice } from "./types";

export interface MoneyItem {
  value: DecimalInput;
  currency: string;
}

export interface PortfolioInput {
  baseCurrency: string;
  accounts: readonly CashAccount[];
  assets: readonly { id: string; type: AssetType }[];
  transactions: readonly FinanceTransaction[];
  quotes: ReadonlyMap<string, QuotedPrice>;
  rates: Rates;
  cashBalances: readonly ManualCashBalance[];
  otherAssets: readonly MoneyItem[];
  liabilities: readonly MoneyItem[];
}

export type AllocationKey = AssetType | "CASH" | "LOAN" | "OTHER";

export interface PositionView extends Position {
  /** null – rinkos vertė nežinoma. */
  marketValue: Decimal | null;
  unrealizedPnL: Decimal | null;
  quote: QuotedPrice | null;
}

export interface PortfolioSummary {
  netWorth: Decimal;
  portfolioValue: Decimal;
  investedCapital: Decimal;
  unrealizedPnL: Decimal;
  realizedPnL: Decimal;
  dividends: Decimal;
  /** Palūkanos už pinigus ir brokerio premijos. */
  otherIncome: Decimal;
  fees: Decimal;
  totalReturn: Decimal;
  totalReturnPercent: Decimal | null;
  netContributions: Decimal;
  /** Be sutelktinio financavimo platformų. */
  cash: Decimal;
  /** Sutelktinio financavimo platformų vertė su palūkanomis. */
  loans: Decimal;
  /** Į platformas įmokėta suma, atėmus išėmimus. */
  loansInvested: Decimal;
  cashBalances: CashBalance[];
  otherAssets: Decimal;
  liabilities: Decimal;
  valueByType: Record<AssetType, Decimal>;
  allocation: AllocationSlice<AllocationKey>[];
  positions: PositionView[];
  missing: MissingValuation[];
  /** Valiutos, kurių kurso trūksta bet kuriai sumai. */
  missingCurrencies: string[];
  /** false – dalies turto įvertinti negalima, todėl sumos nepilnos. */
  isComplete: boolean;
}

export function buildPortfolioSummary(input: PortfolioInput): PortfolioSummary {
  const { baseCurrency, rates, transactions } = input;
  const missingCurrencies = new Set<string>();

  const toBase = (items: readonly MoneyItem[]): Decimal =>
    sum(
      items.map(({ value, currency }) => {
        if (dec(value).isZero()) return ZERO;
        const converted = convertToBase(value, currency, baseCurrency, rates);
        if (!converted) missingCurrencies.add(currency);
        return converted ?? ZERO;
      }),
    );

  const prices = resolvePrices(transactions, input.quotes);
  const valuation = { baseCurrency, prices, rates };
  const positions = calculatePositions(transactions);
  const portfolio = calculatePortfolioValue(positions, valuation);
  for (const { assetId, reason } of portfolio.missing) {
    if (reason === "FX_RATE") missingCurrencies.add(prices.get(assetId)!.currency);
  }

  const unrealized = calculateUnrealizedPnL(positions, valuation);
  const realizedPnL = calculateRealizedPnL(positions);
  const { dividends, otherIncome, fees } = calculateIncomeAndFees(transactions);
  const totalReturn = calculateTotalReturn({
    unrealizedPnL: unrealized.value,
    realizedPnL,
    dividends,
    otherIncome,
    fees,
    totalPurchased: sum(positions.map((p) => p.totalPurchased)),
  });

  const cashBalances = calculateCashBalances(input.accounts, transactions, input.cashBalances);
  const platformIds = new Set(input.accounts.filter((a) => a.isPlatform).map((a) => a.id));
  const balanceOf = (isPlatform: boolean) =>
    toBase(
      cashBalances
        .filter((c) => platformIds.has(c.accountId) === isPlatform)
        .map((c) => ({ value: c.balance, currency: c.currency })),
    );
  const cash = balanceOf(false);
  const loans = balanceOf(true);
  const otherAssets = toBase(input.otherAssets);
  const liabilities = toBase(input.liabilities);

  const typeOf = new Map(input.assets.map((a) => [a.id, a.type]));
  const valueByType: Record<AssetType, Decimal> = {
    STOCK: ZERO,
    BITCOIN: ZERO,
    ETF: ZERO,
    CRYPTO: ZERO,
    PENSION_FUND: ZERO,
  };
  for (const [assetId, value] of portfolio.byAsset) {
    const type = typeOf.get(assetId);
    if (!type) throw new Error(`Nežinomas turtas ${assetId}`);
    valueByType[type] = valueByType[type].plus(value);
  }

  return {
    netWorth: calculateNetWorth({ portfolioValue: portfolio.value, cash, loans, otherAssets, liabilities }),
    portfolioValue: portfolio.value,
    investedCapital: calculateInvestedCapital(positions),
    unrealizedPnL: unrealized.value,
    realizedPnL,
    dividends,
    otherIncome,
    fees,
    totalReturn: totalReturn.value,
    totalReturnPercent: totalReturn.percent,
    netContributions: calculateNetContributions(transactions),
    cash,
    loans,
    loansInvested: loansInvested(transactions, platformIds),
    cashBalances,
    otherAssets,
    liabilities,
    valueByType,
    allocation: calculateAssetAllocation<AllocationKey>([
      ...(Object.entries(valueByType) as [AssetType, Decimal][]).map(([key, value]) => ({ key, value })),
      { key: "CASH", value: cash },
      { key: "LOAN", value: loans },
      { key: "OTHER", value: otherAssets },
    ]),
    positions: positions.map((p) => ({
      ...p,
      marketValue: p.quantity.isZero() ? ZERO : (portfolio.byAsset.get(p.assetId) ?? null),
      unrealizedPnL: p.quantity.isZero() ? ZERO : (unrealized.byAsset.get(p.assetId) ?? null),
      quote: prices.get(p.assetId) ?? null,
    })),
    missing: portfolio.missing,
    missingCurrencies: [...missingCurrencies].sort(),
    isComplete: portfolio.missing.length === 0 && missingCurrencies.size === 0,
  };
}
