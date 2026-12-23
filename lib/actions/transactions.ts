"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { parseTransactionsCsv } from "@/lib/csv/parse";
import { findRate, rememberRates } from "@/lib/data/fx";
import { listAccounts, listAssets } from "@/lib/data/queries";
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

/**
 * CSV importas. Failas serveryje išnagrinėjamas iš naujo – naršyklės peržiūra nepasitikima.
 * Visos operacijos įrašomos viena užklausa: arba visos, arba nė viena.
 */
export async function importTransactions(
  rawText: string,
  rawDefaultAccountId: string | null,
): Promise<ActionResult> {
  const session = await requireSession();
  const text = z.string().max(3_000_000).parse(rawText);
  const defaultAccountId = z.uuid().nullable().parse(rawDefaultAccountId);
  const { baseCurrency, id: workspaceId } = session.workspace;

  const [accounts, assets] = await Promise.all([listAccounts(session), listAssets(session)]);
  const parsed = parseTransactionsCsv(text, { accounts, assets, defaultAccountId });
  if (parsed.errors.length > 0) {
    return { ok: false, error: `Faile yra klaidų (${parsed.errors.length}). Nieko neimportuota.` };
  }
  if (parsed.rows.length === 0) return { ok: false, error: "Faile nėra operacijų." };

  const rateCache = new Map<string, string | null>();
  const rates = new Map<number, string>();
  for (const { line, input: t } of parsed.rows) {
    if (t.currency === baseCurrency) {
      rates.set(line, "1");
      continue;
    }
    const key = `${t.currency}|${t.tradeDate}`;
    if (!t.fxRate && !rateCache.has(key)) rateCache.set(key, await findRate(session, t.currency, t.tradeDate));
    const rate = t.fxRate ?? rateCache.get(key);
    if (!rate) {
      return {
        ok: false,
        error: `${line} eilutė: nėra ${t.currency} kurso ${t.tradeDate}. Užpildykite fx_rate stulpelį arba įveskite kursą skiltyje „Kainos“.`,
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

  // Raktas iš eilutės turinio: tą patį failą importavus dar kartą, dublikatai praleidžiami.
  // Vienodos eilutės tame pačiame faile (du identiški sandoriai) skiriamos pagal eilės numerį.
  const occurrences = new Map<string, number>();
  const rows = parsed.rows.map(({ line, symbol, input: t }) => {
    const row = toRow(session, { ...t, assetId: symbol ? (assetIds.get(symbol) ?? null) : null }, rates.get(line)!);
    const content = JSON.stringify([
      t.type, t.tradeDate, t.accountId, symbol, t.quantity, t.price, t.amount, t.currency, t.fee, t.tax, t.note,
    ]);
    const occurrence = (occurrences.get(content) ?? 0) + 1;
    occurrences.set(content, occurrence);
    return { ...row, import_key: createHash("sha256").update(`${content}#${occurrence}`).digest("hex") };
  });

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
  refresh();
  const imported = count ?? 0;
  const skipped = rows.length - imported;
  return {
    ok: true,
    message: `Importuota operacijų: ${imported}${skipped ? `. Praleista dublikatų: ${skipped}` : ""}`,
  };
}
