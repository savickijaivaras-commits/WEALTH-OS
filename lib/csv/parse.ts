import Papa from "papaparse";
import { ASSET_TYPES, type AssetType, type TransactionType } from "@/lib/finance/types";
import { transactionSchema, type TransactionInput } from "@/lib/validations/finance";

export const CSV_COLUMNS = [
  "date", "type", "account", "symbol", "asset_type", "asset_name",
  "quantity", "price", "amount", "currency", "fee", "tax", "fx_rate", "note",
] as const;
type Column = (typeof CSV_COLUMNS)[number];
const REQUIRED: Column[] = ["date", "type", "currency"];
export const MAX_CSV_ROWS = 5000;

const TYPE_ALIASES: Record<string, TransactionType> = {
  BUY: "BUY", PIRKIMAS: "BUY",
  SELL: "SELL", PARDAVIMAS: "SELL",
  DEPOSIT: "DEPOSIT", ĮMOKA: "DEPOSIT",
  WITHDRAWAL: "WITHDRAWAL", IŠĖMIMAS: "WITHDRAWAL",
  DIVIDEND: "DIVIDEND", DIVIDENDAI: "DIVIDEND",
  FEE: "FEE", MOKESTIS: "FEE",
  ADJUSTMENT: "ADJUSTMENT", KOREKCIJA: "ADJUSTMENT",
};

export interface CsvContext {
  accounts: readonly { id: string; name: string; track_cash: boolean }[];
  assets: readonly { id: string; symbol: string }[];
  defaultAccountId: string | null;
}

export interface CsvRow {
  /** Eilutės numeris faile (antraštė – 1). */
  line: number;
  symbol: string | null;
  input: TransactionInput;
}

export interface CsvResult {
  rows: CsvRow[];
  newAssets: { type: AssetType; symbol: string; name: string; currency: string }[];
  errors: { line: number; message: string }[];
}

/** Laikinas id turtui, kuris bus sukurtas importo metu; į duomenų bazę nepatenka. */
const PENDING_ASSET_ID = "00000000-0000-4000-8000-000000000000";

const FIELD_COLUMNS: Record<string, Column> = {
  type: "type", tradeDate: "date", accountId: "account", assetId: "symbol", quantity: "quantity",
  price: "price", amount: "amount", currency: "currency", fee: "fee", tax: "tax", fxRate: "fx_rate", note: "note",
};

export function parseTransactionsCsv(text: string, context: CsvContext): CsvResult {
  const result: CsvResult = { rows: [], newAssets: [], errors: [] };
  const fail = (line: number, message: string) => result.errors.push({ line, message });

  const { data, errors, meta } = Papa.parse<string[]>(text.replace(/^\ufeff/, "").trimEnd(), {
    delimitersToGuess: [";", ",", "\t"],
  });
  if (errors.some((e) => e.type === "Quotes")) {
    fail((errors[0]?.row ?? 0) + 1, "Netaisyklingos kabutės");
    return result;
  }
  const header = (data[0] ?? []).map((h) => h.trim().toLowerCase());
  const unknown = header.filter((h) => h !== "" && !CSV_COLUMNS.includes(h as Column));
  const missing = REQUIRED.filter((c) => !header.includes(c));
  if (missing.length > 0) fail(1, `Trūksta stulpelių: ${missing.join(", ")}`);
  if (unknown.length > 0) fail(1, `Nežinomi stulpeliai: ${unknown.join(", ")}`);
  if (new Set(header).size !== header.length) fail(1, "Stulpelių pavadinimai kartojasi");
  if (data.length - 1 > MAX_CSV_ROWS) fail(1, `Daugiausia ${MAX_CSV_ROWS} operacijų viename faile`);
  if (result.errors.length > 0) return result;

  const accountsByName = new Map(context.accounts.map((a) => [a.name.trim().toLowerCase(), a]));
  const accountsById = new Map(context.accounts.map((a) => [a.id, a]));
  const assetIds = new Map(context.assets.map((a) => [a.symbol, a.id]));

  data.slice(1).forEach((cells, index) => {
    const line = index + 2;
    if (cells.every((c) => c.trim() === "")) return;
    if (cells.length > header.length) {
      fail(line, "Per daug stulpelių. Tekstą su skirtuku rašykite kabutėse");
      return;
    }
    const get = (column: Column) => cells[header.indexOf(column)]?.trim() ?? "";

    // Kableliais skirtame faile „1,234" gali reikšti ir 1234, ir 1.234 – nespėjame.
    const ambiguous = (["quantity", "price", "amount", "fee", "tax", "fx_rate"] as const).find(
      (c) => meta.delimiter === "," && /^[+-]?[1-9]\d{0,2},\d{3}$/.test(get(c)),
    );
    if (ambiguous) {
      fail(line, `${ambiguous}: „${get(ambiguous)}“ dviprasmiškas. Dešimtainei daliai naudokite tašką`);
      return;
    }

    const type = TYPE_ALIASES[get("type").toUpperCase()];
    if (!type) {
      fail(line, `type: nežinomas operacijos tipas „${get("type")}“`);
      return;
    }

    const accountName = get("account");
    const account = accountName
      ? accountsByName.get(accountName.toLowerCase())
      : accountsById.get(context.defaultAccountId ?? "");
    if (!account) {
      fail(line, accountName ? `account: sąskaitos „${accountName}“ nėra` : "account: nenurodyta sąskaita");
      return;
    }
    if (!account.track_cash && (type === "DEPOSIT" || type === "WITHDRAWAL")) {
      fail(line, `account: „${account.name}“ likutis įvedamas rankiniu būdu, todėl įmokos ir išėmimai negalimi`);
      return;
    }

    const symbol = get("symbol").toUpperCase() || null;
    const currency = get("currency").toUpperCase();
    let assetId = symbol ? assetIds.get(symbol) : "";
    let newAsset: CsvResult["newAssets"][number] | null = null;
    if (symbol && assetId === undefined) {
      const assetType = get("asset_type").toUpperCase() as AssetType;
      const name = get("asset_name");
      if (!ASSET_TYPES.includes(assetType) || !name || name.length > 160 || symbol.length > 40) {
        fail(line, `symbol: turto „${symbol}“ dar nėra. Sukurkite jį arba užpildykite asset_type (${ASSET_TYPES.join(", ")}) ir asset_name`);
        return;
      }
      newAsset = { type: assetType, symbol, name, currency };
      assetId = PENDING_ASSET_ID;
    }

    const parsed = transactionSchema.safeParse({
      type,
      tradeDate: get("date").replace(/^(\d{4})[./](\d{2})[./](\d{2})$/, "$1-$2-$3"),
      accountId: account.id,
      assetId,
      quantity: get("quantity"),
      price: get("price"),
      amount: get("amount"),
      currency,
      fee: get("fee"),
      tax: get("tax"),
      fxRate: get("fx_rate"),
      note: get("note"),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const field = String(issue.path[0]);
      fail(line, `${FIELD_COLUMNS[field] ?? field}: ${issue.message}`);
      return;
    }
    if (newAsset && symbol) {
      result.newAssets.push(newAsset);
      assetIds.set(symbol, PENDING_ASSET_ID);
    }
    result.rows.push({ line, symbol: parsed.data.assetId ? symbol : null, input: parsed.data });
  });
  return result;
}
