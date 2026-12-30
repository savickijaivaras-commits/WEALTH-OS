import type { AllocationKey, AssetType, TransactionType } from "@/lib/finance";

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "PLN", "SEK", "NOK", "DKK", "CAD", "AUD", "JPY"] as const;

export const ACCOUNT_TYPES = ["BROKERAGE", "BANK", "CRYPTO", "PENSION", "CASH", "OTHER"] as const;
export const OTHER_ASSET_CATEGORIES = ["REAL_ESTATE", "VEHICLE", "PRECIOUS_METAL", "BUSINESS", "LOAN_GIVEN", "OTHER"] as const;
export const LIABILITY_CATEGORIES = ["MORTGAGE", "LOAN", "CREDIT_CARD", "OTHER"] as const;
export const PENSION_PILLARS = ["II", "III", "OTHER"] as const;

export const TRANSACTION_LABELS: Record<TransactionType, string> = {
  BUY: "Pirkimas",
  SELL: "Pardavimas",
  DEPOSIT: "Įmoka",
  WITHDRAWAL: "Išėmimas",
  DIVIDEND: "Dividendai",
  FEE: "Mokestis",
  ADJUSTMENT: "Korekcija",
};

export const ASSET_LABELS: Record<AssetType, string> = {
  STOCK: "Akcijos",
  ETF: "ETF",
  BITCOIN: "Bitcoin",
  CRYPTO: "Kitos kriptovaliutos",
  PENSION_FUND: "Pensijų fondai",
};

export const ALLOCATION_LABELS: Record<AllocationKey, string> = {
  ...ASSET_LABELS,
  CASH: "Pinigai",
  LOAN: "Sutelktinis financavimas",
  OTHER: "Auksas-Numizmatika",
};

/** Spalva priklauso nuo turto rūšies, ne nuo vietos sąraše. */
export const ALLOCATION_COLORS: Record<AllocationKey, string> = {
  STOCK: "#f1e6da",
  BITCOIN: "#ff4a17",
  ETF: "#7f8796",
  CRYPTO: "#ffb27a",
  PENSION_FUND: "#4d5264",
  CASH: "#8c2c12",
  LOAN: "#6fa39b",
  OTHER: "#d6a03c",
};

/** Duomenų bazės tipas OTHER skirtas sutelktinio financavimo platformoms. */
export const isPlatform = (account: { type: (typeof ACCOUNT_TYPES)[number] }) => account.type === "OTHER";

export const ACCOUNT_LABELS: Record<(typeof ACCOUNT_TYPES)[number], string> = {
  BROKERAGE: "Brokeris",
  BANK: "Bankas",
  CRYPTO: "Kriptovaliutų birža ar piniginė",
  PENSION: "Pensijų kaupimas",
  CASH: "Grynieji",
  OTHER: "Sutelktinis financavimas",
};

export const OTHER_ASSET_LABELS: Record<(typeof OTHER_ASSET_CATEGORIES)[number], string> = {
  REAL_ESTATE: "Nekilnojamasis turtas",
  VEHICLE: "Transportas",
  PRECIOUS_METAL: "Taurieji metalai",
  BUSINESS: "Verslo dalis",
  LOAN_GIVEN: "Suteikta paskola",
  OTHER: "Kita",
};

export const LIABILITY_LABELS: Record<(typeof LIABILITY_CATEGORIES)[number], string> = {
  MORTGAGE: "Būsto paskola",
  LOAN: "Paskola",
  CREDIT_CARD: "Kredito kortelė",
  OTHER: "Kita",
};

export const PILLAR_LABELS: Record<(typeof PENSION_PILLARS)[number], string> = {
  II: "II pakopa",
  III: "III pakopa",
  OTHER: "Kita",
};

const PRICE_SOURCE_LABELS: Record<string, string> = {
  MANUAL: "Įvesta rankiniu būdu",
  TRADE: "Paskutinio sandorio kaina",
  COINGECKO: "CoinGecko",
  EODHD: "EODHD",
  ECB: "ECB",
  TRANSACTION: "Iš operacijos",
  IBKR: "IBKR ataskaita",
};

/** Šaltinis saugomas kaip „TIEKĖJAS“ arba „TIEKĖJAS:ką rado“, pvz., „COINGECKO:ethereum“. */
export function priceSourceLabel(source: string): string {
  const [id = "", reference] = source.split(":", 2);
  const label = PRICE_SOURCE_LABELS[id] ?? id;
  return reference ? `${label} (${reference})` : label;
}

export const toOptions = <K extends string>(labels: Record<K, string>) =>
  (Object.entries(labels) as [K, string][]).map(([value, label]) => ({ value, label }));

export const currencyOptions = CURRENCIES.map((value) => ({ value, label: value }));
