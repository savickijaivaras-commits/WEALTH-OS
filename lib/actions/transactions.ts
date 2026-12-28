"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { parseTransactionsCsv } from "@/lib/csv/parse";
import { compareCash, compareWithStored } from "@/lib/csv/reconcile";
import type { BrokerStatement, CsvRow } from "@/lib/csv/types";
import { findHistoricalRates, findRate, rememberRates } from "@/lib/data/fx";
import { listAccounts, listAssets, listCashBalances, listTransactions, toFinanceTransaction } from "@/lib/data/queries";
import { saveAutomatic } from "@/lib/data/save-automatic";
import { formatMoney } from "@/lib/format";
import { requireSession, type Session } from "@/lib/session";
import { transactionSchema, type TransactionInput } from "@/lib/validations/finance";
import type { ActionResult } from "@/types/action";
import { describeDbError, invalid, NOT_FOUND, refresh } from "./helpers";

const toRow = (session: Session, t: TransactionInput, fxRate: string) => ({
  workspace_id: session.workspace.id,
  account_id: t.accountId,
  asset_id: t.assetId,
  type: t.type,
  trade_date: t.tradeDate,
  quantity: t.quantity,
  price: t.price,
  amount: t.amount,
  currency: t.currency,
  fee: t.fee,
  tax: t.tax,
  fx_rate: fxRate,
  note: t.note,
});

export async function saveTransaction(rawId: string | null, input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const id = z.uuid().nullable().parse(rawId);
  const parsed = transactionSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const t = parsed.data;

  if (t.type === "DEPOSIT" || t.type === "WITHDRAWAL") {
    const account = (await listAccounts(session)).find((a) => a.id === t.accountId);
    if (account && !account.track_cash) {
      return {
        ok: false,
        error: "Šios sąskaitos likutis įvedamas rankiniu būdu.",
        fieldErrors: { accountId: "Įjunkite likučio skaičiavimą iš operacijų arba atnaujinkite likutį skiltyje „Sąskaitos“" },
      };
    }
  }

  const foreign = t.currency !== session.workspace.baseCurrency;
  const fxRate = foreign ? (t.fxRate ?? (await findRate(session, t.currency, t.tradeDate))) : "1";
  if (!fxRate) {
    return {
      ok: false,
      error: "Trūksta valiutos kurso.",
      fieldErrors: { fxRate: `Įveskite ${t.currency} kursą operacijos dieną` },
    };
  }

  const row = toRow(session, t, fxRate);
  const table = session.supabase.from("transactions");
  const { data, error } = await (id
    ? table.update(row).eq("id", id).eq("workspace_id", session.workspace.id)
    : table.insert(row)
  ).select("id");
  if (error) return { ok: false, error: describeDbError(error) };
  if (data.length === 0) return NOT_FOUND;

  if (foreign && t.fxRate) await rememberRates(session, [{ currency: t.currency, date: t.tradeDate, rate: t.fxRate }]);
  refresh();
  return { ok: true, message: "Operacija išsaugota" };
}

/** Tiek UUID telpa į vienos užklausos adresą. */
const DELETE_BATCH = 100;

/**
 * CSV importas. Failas serveryje išnagrinėjamas iš naujo – naršyklės peržiūra nepasitikima.
 * Visos operacijos įrašomos viena užklausa: arba visos, arba nė viena.
 * Brokerio ataskaita papildomai sutikrinama su jau įrašytomis tos sąskaitos operacijomis;
 * `rawReplace` leidžia to paties laikotarpio operacijas pakeisti ataskaitos duomenimis.
 */
export async function importTransactions(
  rawText: string,
  rawDefaultAccountId: string | null,
  rawReplace = false,
): Promise<ActionResult<{ warning: string | null }>> {
  const session = await requireSession();
  const text = z.string().max(3_000_000).parse(rawText);
  const defaultAccountId = z.uuid().nullable().parse(rawDefaultAccountId);
  const replace = z.boolean().parse(rawReplace);
  const { baseCurrency, id: workspaceId } = session.workspace;

  const [accounts, assets] = await Promise.all([listAccounts(session), listAssets(session)]);
  const parsed = parseTransactionsCsv(text, { accounts, assets, defaultAccountId });
  if (parsed.errors.length > 0) {
    return { ok: false, error: `Faile yra klaidų (${parsed.errors.length}). Nieko neimportuota.` };
  }
  const { statement } = parsed;
  if (parsed.rows.length === 0) return { ok: false, error: "Faile nėra operacijų." };

  const importKeys = createImportKeys(parsed.rows);
  let outdatedIds: string[] = [];
  if (statement) {
    const stored = (await listTransactions(session))
      .filter((t) => t.account_id === defaultAccountId)
      .map((t) => ({ ...toFinanceTransaction(t), importKey: t.import_key }));
    const comparison = compareWithStored(statement, stored, new Map(assets.map((a) => [a.id, a.symbol])), new Set(importKeys));
    if (comparison.gap) return { ok: false, error: comparison.gap };
    outdatedIds = comparison.outdatedIds;
    if (outdatedIds.length > 0 && !replace) {
      return {
        ok: false,
        error: `Sąskaitoje jau yra kitų ${statement.start} – ${statement.end} operacijų (${outdatedIds.length}). Kad nesidubliuotų, pažymėkite „Pakeisti anksčiau įrašytas šio laikotarpio operacijas“ ir importuokite dar kartą.`,
      };
    }
  }

  const foreign = parsed.rows.map((r) => r.input).filter((t) => t.currency !== baseCurrency);
  const rateCache = new Map<string, string | null>(
    statement ? await findHistoricalRates(session, foreign.map((t) => ({ currency: t.currency, date: t.tradeDate }))) : [],
  );
  const rates = new Map<number, string>();
  for (const { line, input: t } of parsed.rows) {
    if (t.currency === baseCurrency) {
      rates.set(line, "1");
      continue;
    }
    const key = `${t.currency}|${t.tradeDate}`;
    if (!statement && !t.fxRate && !rateCache.has(key)) {
      rateCache.set(key, await findRate(session, t.currency, t.tradeDate));
    }
    const rate = t.fxRate ?? rateCache.get(key);
    if (!rate) {
      return {
        ok: false,
        error: statement
          ? `Nepavyko gauti ${t.currency} kurso ${t.tradeDate}. Nieko neimportuota, bandykite vėliau.`
          : `${line} eilutė: nėra ${t.currency} kurso ${t.tradeDate}. Užpildykite fx_rate stulpelį arba įveskite kursą skiltyje „Kainos“.`,
      };
    }
    rates.set(line, rate);
  }

  if (parsed.newAssets.length > 0) {
    const { error } = await session.supabase
      .from("assets")
      .upsert(
        parsed.newAssets.map((a) => ({ ...a, workspace_id: workspaceId })),
        { onConflict: "workspace_id,symbol", ignoreDuplicates: true },
      );
    if (error) return { ok: false, error: describeDbError(error) };
  }
  const assetIds = new Map((await listAssets(session)).map((a) => [a.symbol, a.id]));

  const rows = parsed.rows.map(({ line, symbol, input: t }, index) => ({
    ...toRow(session, { ...t, assetId: symbol ? (assetIds.get(symbol) ?? null) : null }, rates.get(line)!),
    import_key: importKeys[index]!,
  }));

  const { count, error } = await session.supabase
    .from("transactions")
    .upsert(rows, { onConflict: "workspace_id,import_key", ignoreDuplicates: true, count: "exact" });
  if (error) return { ok: false, error: describeDbError(error) };

  await rememberRates(
    session,
    parsed.rows.flatMap(({ input: t }) =>
      t.fxRate && t.currency !== baseCurrency ? [{ currency: t.currency, date: t.tradeDate, rate: t.fxRate }] : [],
    ),
  );
  const imported = count ?? 0;
  const skipped = rows.length - imported;
  let message = `Importuota operacijų: ${imported}${skipped ? `. Praleista dublikatų: ${skipped}` : ""}`;
  if (!statement) {
    refresh();
    return { ok: true, message };
  }

  // Senos šalinamos tik įrašius naujas. Nutrūkus pakanka importuoti dar kartą.
  for (let from = 0; from < outdatedIds.length; from += DELETE_BATCH) {
    const { error: deleteError } = await session.supabase
      .from("transactions")
      .delete()
      .eq("workspace_id", workspaceId)
      .in("id", outdatedIds.slice(from, from + DELETE_BATCH));
    if (deleteError) {
      refresh();
      return {
        ok: false,
        error: `Naujos operacijos įrašytos, bet ne visos senos pašalintos. Importuokite failą dar kartą. ${describeDbError(deleteError)}`,
      };
    }
  }
  if (outdatedIds.length > 0) message += `. Pašalinta senų: ${outdatedIds.length}`;

  const warning = await finishStatement(session, statement, defaultAccountId!, assetIds);
  refresh();
  return { ok: true, message, data: { warning } };
}

/**
 * Raktai iš eilučių turinio: tą patį failą importavus dar kartą, dublikatai praleidžiami.
 * Vienodos eilutės tame pačiame faile (du identiški sandoriai) skiriamos pagal eilės numerį.
 */
function createImportKeys(rows: readonly CsvRow[]): string[] {
  const occurrences = new Map<string, number>();
  return rows.map(({ symbol, input: t }) => {
    const content = JSON.stringify([
      t.type, t.tradeDate, t.accountId, symbol, t.quantity, t.price, t.amount, t.currency, t.fee, t.tax, t.note,
    ]);
    const occurrence = (occurrences.get(content) ?? 0) + 1;
    occurrences.set(content, occurrence);
    return createHash("sha256").update(`${content}#${occurrence}`).digest("hex");
  });
}

/** Įrašo laikotarpio pabaigos kainas bei kursus ir sutikrina pinigų likutį. Operacijos tuo metu jau įrašytos. */
async function finishStatement(
  session: Session,
  statement: BrokerStatement,
  accountId: string,
  assetIds: ReadonlyMap<string, string>,
): Promise<string | null> {
  const warnings: string[] = [];
  try {
    await saveAutomatic(
      session,
      { table: "asset_prices", key: "asset_id", date: "price_date", value: "price", onConflict: "asset_id,price_date" },
      statement.prices.flatMap(({ symbol, price, currency }) => {
        const assetId = assetIds.get(symbol);
        return assetId
          ? [{ workspace_id: session.workspace.id, asset_id: assetId, price, currency, price_date: statement.end, source: "IBKR" }]
          : [];
      }),
    );
  } catch (reason) {
    console.error(reason);
    warnings.push("Nepavyko įrašyti ataskaitos kainų, todėl vertė gali būti apskaičiuota pagal paskutinio sandorio kainą.");
  }
  if (statement.baseCurrency === session.workspace.baseCurrency) {
    await rememberRates(session, statement.rates.map((r) => ({ ...r, date: statement.end })));
  }

  const [transactions, manual] = await Promise.all([listTransactions(session), listCashBalances(session)]);
  const differences = compareCash(
    statement,
    accountId,
    transactions.map(toFinanceTransaction),
    manual.map((c) => ({ accountId: c.account_id, currency: c.currency, balance: c.balance, asOf: c.as_of })),
  );
  if (differences.length > 0) {
    const describe = (d: (typeof differences)[number]) =>
      `programoje ${formatMoney(d.actual.toString(), d.currency)}, IBKR ${formatMoney(d.expected.toString(), d.currency)}`;
    warnings.push(
      `Pinigų likutis ${statement.end} nesutampa su IBKR: ${differences.map(describe).join("; ")}. Patikrinkite, ar importuotos visos ankstesnės ataskaitos ir ar sąskaitai neįvestas rankinis likutis.`,
    );
  }
  return warnings.join(" ") || null;
}
