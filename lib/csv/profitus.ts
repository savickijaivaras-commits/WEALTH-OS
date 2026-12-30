import Papa from "papaparse";
import { dec, parseDecimalInput } from "@/lib/finance/decimal";
import { interestNote } from "@/lib/finance/loans";
import { transactionSchema } from "@/lib/validations/finance";
import type { CsvContext, CsvResult } from "./types";

const COLUMNS = {
  code: "Projekto nr.",
  name: "Projekto pav.",
  date: "Data",
  amount: "Metinė grąža",
  extra: "Padidintos palūkanos",
} as const;

const clean = (text: string) => text.replace(/^\ufeff/, "").trimEnd();
const parseHeader = (cells: readonly string[] | undefined) => (cells ?? []).map((h) => h.trim().normalize("NFC"));

/** Profitus gautų palūkanų failas („interest-received.csv“). */
export function isProfitusInterest(text: string): boolean {
  const header = parseHeader(Papa.parse<string[]>(clean(text), { preview: 1 }).data[0]);
  return header.includes(COLUMNS.code) && header.includes(COLUMNS.amount);
}

/**
 * Kiekviena eilutė tampa sąskaitos korekcija su atpažįstama pastaba, todėl papildomos lentelės nereikia.
 * „Metinė grąža“ yra visa išmokėta suma: „Padidintos palūkanos“ (už vėlavimą) į ją jau įeina.
 */
export function parseProfitusInterest(text: string, context: CsvContext): CsvResult {
  const result: CsvResult = { rows: [], newAssets: [], errors: [] };
  const fail = (line: number, message: string) => void result.errors.push({ line, message });

  const { data, errors } = Papa.parse<string[]>(clean(text));
  if (errors.some((e) => e.type === "Quotes")) {
    fail((errors[0]?.row ?? 0) + 1, "Netaisyklingos kabutės");
    return result;
  }
  const header = parseHeader(data[0]);
  const missing = Object.values(COLUMNS).filter((c) => !header.includes(c));
  if (missing.length > 0) {
    fail(1, `Trūksta stulpelių: ${missing.join(", ")}`);
    return result;
  }
  const account = context.accounts.find((a) => a.id === context.defaultAccountId);
  if (!account) {
    fail(0, "Pasirinkite sąskaitą, kuriai priklauso Profitus palūkanos.");
    return result;
  }

  data.slice(1).forEach((cells, index) => {
    const line = index + 2;
    if (cells.every((c) => c.trim() === "")) return;
    const get = (column: keyof typeof COLUMNS) => cells[header.indexOf(COLUMNS[column])]?.trim() ?? "";
    // „1,234“ gali reikšti ir 1234, ir 1.234 – nespėjame.
    const ambiguous = [get("amount"), get("extra")].find((v) => /^[+-]?[1-9]\d{0,2},\d{3}$/.test(v));
    if (ambiguous) return fail(line, `Suma „${ambiguous}“ dviprasmiška`);
    const code = get("code");
    if (!/^P\d{8}(-\d+)?$/.test(code)) return fail(line, `${COLUMNS.code}: „${code}“ neatpažintas`);
    const amount = parseDecimalInput(get("amount"));
    const extra = parseDecimalInput(get("extra") || "0");
    if (amount === null || !dec(amount).gt(0)) return fail(line, `${COLUMNS.amount}: suma turi būti didesnė už 0`);
    if (extra === null || dec(extra).lt(0) || dec(extra).gt(dec(amount))) {
      return fail(line, `${COLUMNS.extra}: suma negali būti didesnė už „${COLUMNS.amount}“`);
    }
    const parsed = transactionSchema.safeParse({
      type: "ADJUSTMENT",
      tradeDate: get("date").slice(0, 10),
      accountId: account.id,
      amount,
      // Profitus paskolos teikiamos tik eurais, valiutos stulpelio faile nėra.
      currency: "EUR",
      note: interestNote(code, get("name")),
    });
    if (!parsed.success) return fail(line, parsed.error.issues[0]!.message);
    result.rows.push({ line, symbol: null, input: parsed.data });
  });
  return result;
}
