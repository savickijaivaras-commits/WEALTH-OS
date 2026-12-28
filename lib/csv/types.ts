import type { AssetType, Decimal } from "@/lib/finance";
import type { TransactionInput } from "@/lib/validations/finance";

export interface CsvContext {
  accounts: readonly { id: string; name: string; track_cash: boolean }[];
  assets: readonly { id: string; symbol: string }[];
  defaultAccountId: string | null;
}

export interface CsvRow {
  /** Eilutės numeris faile (antraštė – 1). Brokerio ataskaitoje – operacijos eilės numeris. */
  line: number;
  symbol: string | null;
  input: TransactionInput;
}

export interface CsvResult {
  rows: CsvRow[];
  newAssets: { type: AssetType; symbol: string; name: string; currency: string; isin?: string | null }[];
  /** line = 0 – klaida susijusi su visu failu. */
  errors: { line: number; message: string }[];
  /** Užpildyta tik brokerio ataskaitai. */
  statement?: BrokerStatement;
}

/** Brokerio ataskaitos likučiai, su kuriais sutikrinamos operacijos. */
export interface BrokerStatement {
  start: string;
  end: string;
  baseCurrency: string;
  opening: Balances;
  closing: Balances;
  /** Laikotarpio pabaigos kainos ir kursai (1 valiutos vienetas bazine valiuta). */
  prices: { symbol: string; price: string; currency: string }[];
  rates: { currency: string; rate: string }[];
}

export interface Balances {
  /** Simbolis → kiekis. */
  quantities: Map<string, Decimal>;
  /** Valiuta → pinigų likutis. */
  cash: Map<string, Decimal>;
}

/** Laikinas id turtui, kuris bus sukurtas importo metu; į duomenų bazę nepatenka. */
export const PENDING_ASSET_ID = "00000000-0000-4000-8000-000000000000";
