import Papa from "papaparse";
import { isIsoDate } from "@/lib/dates";
import { cashFlow, dec, Decimal, sum, ZERO, type TransactionType } from "@/lib/finance";
import { transactionSchema } from "@/lib/validations/finance";
import { PENDING_ASSET_ID, type Balances, type CsvContext, type CsvResult } from "./types";

type Row = Record<string, string>;

const MONEY_DECIMALS = 8;
const CASH_TOLERANCE = "0.02";
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const isIbkrStatement = (text: string) => /^\ufeff?Statement,Header,Field Name,Field Value/.test(text);

/** „1,234.5“ → 1234.5; „--“ ir tuščias laukas → 0. */
function num(raw: string | undefined): Decimal {
  const text = (raw ?? "").replaceAll(",", "");
  return /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(text) ? new Decimal(text) : ZERO;
}

const money = (value: Decimal) => value.toDecimalPlaces(MONEY_DECIMALS).toFixed();

/** „January 1, 2024 - December 31, 2024“ arba viena diena. */
function parsePeriod(raw: string): { start: string; end: string } | null {
  const dates = raw.split(" - ").map((part) => {
    const [, month = "", day = "", year = ""] = /^(\w+) (\d{1,2}), (\d{4})$/.exec(part.trim()) ?? [];
    return `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
  });
  const [start = "", end = start] = dates;
  return isIsoDate(start) && isIsoDate(end) ? { start, end } : null;
}

/** Kiekviena eilutė: skyrius, Header arba Data, laukai. Skyriaus viduryje antraštė gali pasikeisti. */
function readSections(text: string): Map<string, Row[]> {
  const { data } = Papa.parse<string[]>(text.replace(/^\ufeff/, ""), { delimiter: ",", skipEmptyLines: true });
  const headers = new Map<string, string[]>();
  const sections = new Map<string, Row[]>();
  for (const [section = "", kind, ...cells] of data) {
    if (kind === "Header") {
      headers.set(section, cells.map((c) => c.trim()));
    } else if (kind === "Data") {
      const header = headers.get(section) ?? [];
      const row = Object.fromEntries(header.flatMap((name, i) => (name ? [[name, cells[i]?.trim() ?? ""]] : [])));
      const rows = sections.get(section);
      if (rows) rows.push(row);
      else sections.set(section, [row]);
    }
  }
  return sections;
}

/**
 * IBKR „Activity Statement“ CSV → programos operacijos.
 *
 * - Valiutos keitimas – dvi pinigų korekcijos per dieną, todėl įmokų suma neiškreipiama.
 * - Iš kitos sąskaitos perkeltos akcijos – kiekio korekcija su savikaina.
 * - Dividendas ir jo mokestis – viena operacija.
 * - Operacijos turi tiksliai paaiškinti likučių pokytį. Jei nepaaiškina (pvz., nežinomas
 *   ataskaitos skyrius), failas atmetamas, o ne įrašomas iš dalies.
 */
export function parseIbkrStatement(text: string, context: CsvContext): CsvResult {
  const result: CsvResult = { rows: [], newAssets: [], errors: [] };
  const fail = (message: string) => result.errors.push({ line: 0, message });

  const account = context.accounts.find((a) => a.id === context.defaultAccountId);
  if (!account) {
    fail("Pasirinkite sąskaitą, kuriai priklauso ši IBKR ataskaita");
    return result;
  }
  if (!account.track_cash) {
    fail(`Sąskaitos „${account.name}“ likutis įvedamas rankiniu būdu. Skiltyje „Sąskaitos“ įjunkite likučio skaičiavimą iš operacijų`);
    return result;
  }

  const sections = readSections(text);
  const get = (name: string) => sections.get(name) ?? [];
  const field = (section: string, name: string) => get(section).find((r) => r["Field Name"] === name)?.["Field Value"] ?? "";
  const period = parsePeriod(field("Statement", "Period"));
  const base = field("Account Information", "Base Currency");
  if (field("Statement", "Title") !== "Activity Statement" || !period || !base) {
    fail("Tai ne IBKR „Activity Statement“ ataskaita anglų kalba");
    return result;
  }
  for (const section of ["Cash Report", "Mark-to-Market Performance Summary"]) {
    if (!sections.has(section)) fail(`Ataskaitoje nėra dalies „${section}“. Atsisiųskite visą „Activity Statement“`);
  }
  if (result.errors.length > 0) return result;

  const instruments = new Map<string, Row>();
  for (const row of get("Financial Instrument Information")) {
    for (const symbol of (row["Symbol"] ?? "").split(",")) instruments.set(symbol.trim().toUpperCase(), row);
  }
  const assetIds = new Map(context.assets.map((a) => [a.symbol, a.id]));

  const add = (t: {
    type: TransactionType;
    date: string;
    currency: string;
    symbol?: string;
    quantity?: Decimal;
    price?: Decimal;
    amount?: Decimal;
    fee?: Decimal;
    tax?: Decimal;
    note: string;
  }) => {
    const symbol = t.symbol?.toUpperCase() || null;
    if (symbol && !assetIds.has(symbol)) {
      const info = instruments.get(symbol);
      if (info?.["Asset Category"] !== "Stocks") {
        fail(`${t.date} ${symbol}: palaikomos tik akcijos ir ETF`);
        return;
      }
      const isin = info["Security ID"] ?? "";
      result.newAssets.push({
        type: info["Type"] === "ETF" ? "ETF" : "STOCK",
        symbol,
        name: info["Description"] || symbol,
        currency: t.currency,
        isin: /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin) ? isin : null,
      });
      assetIds.set(symbol, PENDING_ASSET_ID);
    }
    // Vėlesnėje ataskaitoje taisomi ir ankstesnių metų mokesčiai; pinigai pasikeičia tik dabar.
    const isEarlier = t.date < period.start;
    const parsed = transactionSchema.safeParse({
      type: t.type,
      tradeDate: isEarlier ? period.start : t.date,
      accountId: account.id,
      assetId: symbol ? assetIds.get(symbol) : "",
      quantity: t.quantity?.toFixed(),
      price: t.price && money(t.price),
      amount: t.amount && money(t.amount),
      currency: t.currency,
      fee: t.fee && money(t.fee),
      tax: t.tax && money(t.tax),
      note: `${t.note}${isEarlier ? ` (už ${t.date})` : ""}`.slice(0, 500),
    });
    if (parsed.success) result.rows.push({ line: result.rows.length + 1, symbol: parsed.data.assetId ? symbol : null, input: parsed.data });
    else fail(`${t.date} ${symbol ?? t.note}: ${parsed.error.issues[0]!.message}`);
  };

  /** Pajamos ir grąžinimai be atskiro operacijos tipo – pinigų korekcija, išlaidos – mokestis. */
  const addOther = (date: string, currency: string, amount: Decimal, note: string) => {
    if (money(amount) === "0") return;
    if (amount.gt(0)) add({ type: "ADJUSTMENT", date, currency, amount, note });
    else add({ type: "FEE", date, currency, amount: amount.negated(), note });
  };

  const orders = get("Trades").filter((r) => r["DataDiscriminator"] === "Order");
  const dayOf = (row: Row) => (row["Date/Time"] ?? "").slice(0, 10);

  const exchanged = new Map<string, Map<string, Decimal>>();
  for (const row of orders.filter((r) => r["Asset Category"] === "Forex")) {
    const day = exchanged.get(dayOf(row)) ?? new Map<string, Decimal>();
    exchanged.set(dayOf(row), day);
    const change = (currency: string, value: Decimal) => day.set(currency, (day.get(currency) ?? ZERO).plus(value));
    change((row["Symbol"] ?? "").split(".")[0]!, num(row["Quantity"]));
    change(row["Currency"] ?? "", num(row["Proceeds"]));
    change(base, num(row[`Comm in ${base}`]));
  }
  for (const [date, day] of exchanged) {
    for (const [currency, amount] of day) {
      if (money(amount) !== "0") add({ type: "ADJUSTMENT", date, currency, amount, note: "Valiutos keitimas" });
    }
  }

  const buys = new Map<string, Decimal>();
  const sold = new Set<string>();
  for (const row of orders.filter((r) => r["Asset Category"] !== "Forex")) {
    const symbol = row["Symbol"] ?? "";
    const currency = row["Currency"] ?? "";
    const quantity = num(row["Quantity"]);
    const price = num(row["T. Price"]);
    const commission = num(row["Comm/Fee"]);
    const fee = commission.isNegative() ? commission.negated() : ZERO;
    if (quantity.isNegative()) sold.add(symbol);
    else buys.set(symbol, (buys.get(symbol) ?? ZERO).plus(quantity.times(price)).plus(fee));
    add({
      type: quantity.isNegative() ? "SELL" : "BUY",
      date: dayOf(row), currency, symbol, quantity: quantity.abs(), price, fee,
      note: `IBKR ${row["Date/Time"]}`,
    });
    if (commission.gt(0)) addOther(dayOf(row), currency, commission, `${symbol}: grąžinti komisiniai`);
  }

  const readBalances = (cashLabel: string, quantityColumn: string): Balances => ({
    cash: new Map(
      get("Cash Report")
        .filter((r) => r["Currency Summary"] === cashLabel && /^[A-Z]{3}$/.test(r["Currency"] ?? ""))
        .map((r) => [r["Currency"]!, num(r["Total"])]),
    ),
    quantities: new Map(
      get("Mark-to-Market Performance Summary")
        .filter((r) => r["Symbol"] && r["Asset Category"] !== "Forex")
        .map((r) => [r["Symbol"]!.toUpperCase(), num(r[quantityColumn])]),
    ),
  });
  const opening = readBalances("Starting Cash", "Prior Quantity");
  const closing = readBalances("Ending Cash", "Current Quantity");
  const positions = get("Open Positions").filter((r) => r["DataDiscriminator"] === "Summary");

  const transfers = get("Transfers").filter((r) => isIsoDate(r["Date"] ?? "") && !num(r["Qty"]).isZero());
  for (const row of transfers) {
    const symbol = row["Symbol"] ?? "";
    const isOut = row["Direction"] === "Out";
    const position = positions.find((p) => p["Symbol"] === symbol);
    // Savikaina žinoma tik jei visa pozicija susidarė per šį laikotarpį.
    const costKnown =
      !isOut && position && !sold.has(symbol) &&
      (opening.quantities.get(symbol.toUpperCase()) ?? ZERO).isZero() &&
      transfers.filter((t) => t["Symbol"] === symbol).length === 1;
    const value = costKnown
      ? num(position["Cost Basis"]).minus(buys.get(symbol) ?? ZERO)
      : num(row["Market Value"]).abs();
    const sign = isOut ? -1 : 1;
    add({
      type: "ADJUSTMENT",
      date: row["Date"]!, currency: row["Currency"] ?? "", symbol,
      quantity: num(row["Qty"]).abs().times(sign),
      amount: value.times(sign),
      note: `Perkelta ${isOut ? "į kitą sąskaitą" : "iš kitos sąskaitos"} (${costKnown ? "savikaina" : "rinkos vertė"})`,
    });
  }

  for (const row of get("Corporate Actions")) {
    const date = row["Report Date"] ?? "";
    if (!isIsoDate(date)) continue;
    const note = row["Description"] ?? "";
    const currency = row["Currency"] ?? "";
    const symbol = /\(([A-Z0-9. ]+), [^()]*\)\s*$/.exec(note)?.[1];
    const quantity = num(row["Quantity"]);
    if (!quantity.isZero()) {
      if (symbol) add({ type: "ADJUSTMENT", date, currency, symbol, quantity, note });
      else fail(`${date}: neatpažintas įmonės veiksmas „${note}“`);
    }
    const proceeds = num(row["Proceeds"]);
    if (!proceeds.isZero()) add({ type: "ADJUSTMENT", date, currency, amount: proceeds, note });
  }

  const cashRows = (section: string) =>
    get(section).flatMap((r) => {
      const date = r["Date"] || r["Settle Date"] || "";
      return isIsoDate(date) // „Total“ eilutės datos neturi
        ? [{ date, currency: r["Currency"] ?? "", amount: num(r["Amount"]), note: r["Description"] ?? "" }]
        : [];
    });

  for (const { amount, ...row } of cashRows("Deposits & Withdrawals")) {
    if (/Commission Adjustment/i.test(row.note)) addOther(row.date, row.currency, amount, row.note);
    else if (!amount.isZero()) add({ ...row, type: amount.gt(0) ? "DEPOSIT" : "WITHDRAWAL", amount: amount.abs() });
  }

  const dividends = new Map<string, { date: string; currency: string; symbol: string; note: string; gross: Decimal; tax: Decimal }>();
  for (const section of ["Dividends", "Payment In Lieu Of Dividends", "Withholding Tax"]) {
    for (const { amount, ...row } of cashRows(section)) {
      const symbol = /^([A-Z0-9][A-Z0-9. ]*?)\s*\([A-Z]{2}[A-Z0-9]{9}\d\)/.exec(row.note)?.[1] ?? "";
      const key = [row.date, symbol, row.currency].join("|");
      const item = dividends.get(key) ?? { ...row, symbol, gross: ZERO, tax: ZERO };
      if (section === "Withholding Tax") item.tax = item.tax.minus(amount);
      else item.gross = item.gross.plus(amount);
      dividends.set(key, item);
    }
  }
  for (const { date, currency, symbol, note, gross, tax } of dividends.values()) {
    if (symbol && gross.gt(0) && !tax.isNegative() && tax.lte(gross)) {
      add({ type: "DIVIDEND", date, currency, symbol, amount: gross, tax, note });
    } else {
      addOther(date, currency, gross.minus(tax), note);
    }
  }

  for (const section of ["Interest", "Fees", "Commission Adjustments"]) {
    for (const row of cashRows(section)) addOther(row.date, row.currency, row.amount, row.note);
  }

  if (result.errors.length > 0) return result;

  const sumBy = (keyOf: (row: CsvResult["rows"][number]) => string | null, valueOf: (row: CsvResult["rows"][number]) => Decimal) => {
    const totals = new Map<string, Decimal>();
    for (const row of result.rows) {
      const key = keyOf(row);
      if (key) totals.set(key, (totals.get(key) ?? ZERO).plus(valueOf(row)));
    }
    return totals;
  };
  const verify = (opened: Map<string, Decimal>, changes: Map<string, Decimal>, closed: Map<string, Decimal>, tolerance: string) => {
    for (const key of new Set([...opened.keys(), ...changes.keys(), ...closed.keys()])) {
      const actual = sum([opened.get(key) ?? ZERO, changes.get(key) ?? ZERO]);
      const expected = closed.get(key) ?? ZERO;
      if (actual.minus(expected).abs().gt(tolerance)) {
        fail(`${key}: iš operacijų gaunama ${money(actual)}, o ataskaitoje – ${money(expected)}. Ataskaitoje yra operacijų, kurių programa neatpažįsta`);
      }
    }
  };
  verify(
    opening.cash,
    sumBy((r) => r.input.currency, (r) => cashFlow({ ...r.input, id: "", seq: 0, fxRate: "1" })),
    closing.cash,
    CASH_TOLERANCE,
  );
  verify(
    opening.quantities,
    sumBy((r) => r.symbol, (r) => (r.input.type === "SELL" ? dec(r.input.quantity).negated() : dec(r.input.quantity))),
    closing.quantities,
    "0.000001",
  );

  result.statement = {
    ...period,
    baseCurrency: base,
    opening,
    closing,
    prices: positions.map((p) => ({ symbol: p["Symbol"]!.toUpperCase(), price: money(num(p["Close Price"])), currency: p["Currency"] ?? "" })),
    rates: get("Forex Balances")
      .filter((r) => r["Asset Category"] === "Forex" && r["Description"] !== base && num(r["Close Price"]).gt(0))
      .map((r) => ({ currency: r["Description"]!, rate: num(r["Close Price"]).toFixed() })),
  };
  return result;
}
