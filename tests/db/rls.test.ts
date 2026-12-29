import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createDatabase, createUser, type TestUser } from "./database";

const WORKSPACE_TABLES = [
  "workspace_members", "accounts", "assets", "transactions", "asset_prices", "dividends",
  "cash_balances", "pension_positions", "other_assets", "other_asset_values", "liabilities", "exchange_rates",
  "portfolio_snapshots",
] as const;
const ALL_TABLES = ["profiles", "workspaces", ...WORKSPACE_TABLES] as const;
const WRITABLE = WORKSPACE_TABLES.filter((t) => t !== "workspace_members" && t !== "dividends" && t !== "other_asset_values");

let db: PGlite;
let alice: TestUser;
let bob: TestUser;
let aliceAccount: string;
let aliceAsset: string;

const id = async (tx: Transaction, sql: string, params: unknown[]) =>
  (await tx.query<{ id: string }>(sql, params)).rows[0]!.id;

/** Po vieną eilutę kiekvienoje lentelėje, įrašytą paties vartotojo teisėmis. */
async function seed(user: TestUser) {
  return as(db, "authenticated", user.id, async (tx) => {
    const ws = user.workspaceId;
    const account = await id(tx, "insert into accounts (workspace_id, name, type, currency) values ($1, 'Brokeris', 'BROKERAGE', 'EUR') returning id", [ws]);
    const asset = await id(tx, "insert into assets (workspace_id, type, symbol, name, currency) values ($1, 'PENSION_FUND', 'PF', 'Fondas', 'EUR') returning id", [ws]);
    await tx.query("insert into transactions (workspace_id, account_id, asset_id, type, trade_date, quantity, price, currency) values ($1, $2, $3, 'BUY', '2026-01-01', 10, 5, 'EUR')", [ws, account, asset]);
    await tx.query("insert into transactions (workspace_id, account_id, asset_id, type, trade_date, amount, tax, currency) values ($1, $2, $3, 'DIVIDEND', '2026-01-02', 10, 1.5, 'EUR')", [ws, account, asset]);
    await tx.query("insert into asset_prices (workspace_id, asset_id, price, currency, price_date) values ($1, $2, 6, 'EUR', '2026-01-03')", [ws, asset]);
    await tx.query("insert into cash_balances (workspace_id, account_id, currency, balance, as_of) values ($1, $2, 'EUR', 100, '2026-01-01')", [ws, account]);
    await tx.query("insert into pension_positions (workspace_id, asset_id, pillar) values ($1, $2, 'III')", [ws, asset]);
    await tx.query("insert into other_assets (workspace_id, name, category, value, currency, valued_at) values ($1, 'Butas', 'REAL_ESTATE', 1, 'EUR', '2026-01-01')", [ws]);
    await tx.query("insert into liabilities (workspace_id, name, category, balance, currency, as_of) values ($1, 'Paskola', 'MORTGAGE', 1, 'EUR', '2026-01-01')", [ws]);
    await tx.query("insert into exchange_rates (workspace_id, from_currency, to_currency, rate, rate_date) values ($1, 'USD', 'EUR', 0.9, '2026-01-01')", [ws]);
    await tx.query("insert into portfolio_snapshots (workspace_id, snapshot_date, base_currency, net_worth, portfolio_value, invested_capital, cash_value, other_assets_value, liabilities_value, unrealized_pnl, realized_pnl, total_return) values ($1, '2026-01-03', 'EUR', 1, 1, 1, 1, 1, 1, 1, 1, 1)", [ws]);
    return { account, asset };
  });
}

const asAlice = <T>(run: (tx: Transaction) => Promise<T>) => as(db, "authenticated", alice.id, run);
const asBob = <T>(run: (tx: Transaction) => Promise<T>) => as(db, "authenticated", bob.id, run);

beforeAll(async () => {
  db = await createDatabase();
  alice = await createUser(db, "aaaaaaaa-0000-4000-8000-000000000001");
  bob = await createUser(db, "bbbbbbbb-0000-4000-8000-000000000002");
  ({ account: aliceAccount, asset: aliceAsset } = await seed(alice));
  await seed(bob);
});

describe("vartotojų duomenų izoliacija", () => {
  it("RLS įjungtas visose public lentelėse", async () => {
    const { rows } = await db.query<{ relname: string }>(
      "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity order by 1",
    );
    expect(rows.map((r) => r.relname)).toEqual([...ALL_TABLES].sort());
    const all = await db.query("select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'");
    expect(all.rows).toHaveLength(ALL_TABLES.length);
  });

  it.each(WORKSPACE_TABLES)("%s: matomos tik savo workspace eilutės", async (table) => {
    const { rows } = await asBob((tx) => tx.query<{ workspace_id: string }>(`select workspace_id from ${table}`));
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.workspace_id))).toEqual(new Set([bob.workspaceId]));
  });

  it("profiles ir workspaces: matomas tik savas įrašas", async () => {
    await asBob(async (tx) => {
      expect((await tx.query("select id from profiles")).rows).toEqual([{ id: bob.id }]);
      expect((await tx.query("select id from workspaces")).rows).toEqual([{ id: bob.workspaceId }]);
    });
  });

  it.each(["latest_asset_prices", "latest_exchange_rates"])("%s rodinys neapeina RLS", async (view) => {
    const { rows } = await asBob((tx) => tx.query<{ workspace_id: string }>(`select workspace_id from ${view}`));
    expect(rows).toEqual([{ workspace_id: bob.workspaceId }]);
  });

  it.each(WRITABLE)("%s: svetimų eilučių pakeisti ar ištrinti negalima", async (table) => {
    await asBob(async (tx) => {
      const updated = await tx.query(`update ${table} set updated_at = now() where workspace_id = $1`, [alice.workspaceId]);
      expect(updated.affectedRows).toBe(0);
      const deleted = await tx.query(`delete from ${table} where workspace_id = $1`, [alice.workspaceId]);
      expect(deleted.affectedRows).toBe(0);
    });
  });

  it("negalima įrašyti į svetimą workspace ar perkelti į jį savo eilutės", async () => {
    await expect(
      asBob((tx) => tx.query("insert into accounts (workspace_id, name, type, currency) values ($1, 'X', 'BANK', 'EUR')", [alice.workspaceId])),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asBob((tx) => tx.query("update other_assets set workspace_id = $1", [alice.workspaceId])),
    ).rejects.toThrow(/row-level security/);
  });

  it("negalima susieti operacijos su svetima sąskaita ar turtu", async () => {
    await expect(
      asBob((tx) => tx.query("insert into transactions (workspace_id, account_id, type, trade_date, amount, currency) values ($1, $2, 'DEPOSIT', '2026-01-01', 1, 'EUR')", [bob.workspaceId, aliceAccount])),
    ).rejects.toThrow(/foreign key/);
    await expect(
      asBob((tx) => tx.query("insert into asset_prices (workspace_id, asset_id, price, currency, price_date) values ($1, $2, 1, 'EUR', '2026-02-01')", [bob.workspaceId, aliceAsset])),
    ).rejects.toThrow(/foreign key/);
  });

  it("negalima pačiam prisijungti prie svetimo workspace ar pasikelti rolės", async () => {
    await expect(
      asBob((tx) => tx.query("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'OWNER')", [alice.workspaceId, bob.id])),
    ).rejects.toThrow(/permission denied/);
    await expect(asBob((tx) => tx.query("update workspace_members set role = 'OWNER'"))).rejects.toThrow(/permission denied/);
  });

  it.each(ALL_TABLES)("anon negali skaityti %s", async (table) => {
    await expect(as(db, "anon", null, (tx) => tx.query(`select * from ${table}`))).rejects.toThrow(/permission denied/);
  });

  it("VIEWER mato bendro workspace duomenis, bet negali jų keisti", async () => {
    const viewer = await createUser(db, "cccccccc-0000-4000-8000-000000000003");
    await db.query("insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'VIEWER')", [alice.workspaceId, viewer.id]);
    await as(db, "authenticated", viewer.id, async (tx) => {
      expect((await tx.query("select id from accounts")).rows).toEqual([{ id: aliceAccount }]);
      expect((await tx.query("update accounts set name = 'X'")).affectedRows).toBe(0);
    });
    await expect(
      as(db, "authenticated", viewer.id, (tx) =>
        tx.query("insert into other_assets (workspace_id, name, category, value, currency, valued_at) values ($1, 'X', 'OTHER', 1, 'EUR', '2026-01-01')", [alice.workspaceId])),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("kito turto įvertinimų istorija", () => {
  it("nauja data palieka seną vertę, ta pati data ją pataiso, ankstesnė data ištrina vėlesnes", async () => {
    await asAlice(async (tx) => {
      const asset = await id(tx, "insert into other_assets (workspace_id, name, category, value, currency, valued_at) values ($1, 'Moneta', 'PRECIOUS_METAL', 10, 'EUR', '2026-02-01') returning id", [alice.workspaceId]);
      const values = async () =>
        (await tx.query<{ d: string; value: string }>("select value_date::text as d, value from other_asset_values where other_asset_id = $1 order by 1", [asset])).rows.map((r) => [r.d, Number(r.value)]);
      const update = (value: number, date: string) => tx.query("update other_assets set value = $2, valued_at = $3 where id = $1", [asset, value, date]);
      expect(await values()).toEqual([["2026-02-01", 10]]);
      await update(12, "2026-03-01");
      await update(13, "2026-03-01");
      expect(await values()).toEqual([["2026-02-01", 10], ["2026-03-01", 13]]);
      await update(11, "2026-02-15");
      expect(await values()).toEqual([["2026-02-01", 10], ["2026-02-15", 11]]);
      await tx.query("delete from other_assets where id = $1", [asset]);
      expect(await values()).toEqual([]);
    });
  });

  it("tiesiogiai istorijos keisti negalima", async () => {
    await expect(asAlice((tx) => tx.query("delete from other_asset_values"))).rejects.toThrow(/permission denied/);
  });
});

describe("duomenų vientisumas", () => {
  const trade = (type: string, date: string, quantity: string) =>
    asAlice((tx) =>
      tx.query("insert into transactions (workspace_id, account_id, asset_id, type, trade_date, quantity, price, currency) values ($1, $2, $3, $4, $5, $6, 1, 'EUR')", [
        alice.workspaceId, aliceAccount, aliceAsset, type, date, quantity,
      ]));

  it("neleidžia parduoti daugiau nei turima, įskaitant pardavimą prieš pirkimą", async () => {
    await expect(trade("SELL", "2026-02-01", "10.000000000000000001")).rejects.toThrow(/OVERSELL:PF/);
    await expect(trade("SELL", "2025-12-31", "1")).rejects.toThrow(/OVERSELL:PF/);
  });

  it("neleidžia ištrinti ar sumažinti pirkimo, kurio vienetai jau parduoti", async () => {
    await trade("SELL", "2026-02-01", "10");
    await expect(asAlice((tx) => tx.query("delete from transactions where type = 'BUY'"))).rejects.toThrow(/OVERSELL/);
    await expect(asAlice((tx) => tx.query("update transactions set quantity = 9 where type = 'BUY'"))).rejects.toThrow(/OVERSELL/);
    await asAlice((tx) => tx.query("delete from transactions where type = 'SELL'"));
  });

  it("atmeta neteisingos formos operacijas ir NaN", async () => {
    await expect(trade("BUY", "2026-01-01", "-1")).rejects.toThrow(/transactions_shape/);
    await expect(trade("BUY", "2026-01-01", "NaN")).rejects.toThrow(/asset_quantity/);
    await expect(trade("DEPOSIT", "2026-01-01", "1")).rejects.toThrow(/transactions_shape/);
  });

  it("dividendų žurnalas atitinka DIVIDEND operaciją", async () => {
    await asAlice(async (tx) => {
      const net = async () =>
        (await tx.query<{ net_amount: string }>("select net_amount from dividends")).rows.map((r) => Number(r.net_amount));
      expect(await net()).toEqual([8.5]);
      await tx.query("update transactions set amount = 20 where type = 'DIVIDEND'");
      expect(await net()).toEqual([18.5]);
      await tx.query("delete from transactions where type = 'DIVIDEND'");
      expect(await net()).toEqual([]);
      await tx.rollback();
    });
  });

  it("dividendų tiesiogiai keisti negalima", async () => {
    await expect(asAlice((tx) => tx.query("delete from dividends"))).rejects.toThrow(/permission denied/);
  });

  it("bazinė valiuta užrakinta, kai yra operacijų", async () => {
    await expect(asAlice((tx) => tx.query("update workspaces set base_currency = 'USD'"))).rejects.toThrow(/BASE_CURRENCY_LOCKED/);
  });

  it("sąskaitos su operacijomis ištrinti negalima", async () => {
    await expect(asAlice((tx) => tx.query("delete from accounts"))).rejects.toThrow(/foreign key/);
  });

  it("ištrynus vartotoją ištrinami ir jo finansiniai duomenys", async () => {
    const user = await createUser(db, "dddddddd-0000-4000-8000-000000000004");
    await seed(user);
    await db.query("delete from auth.users where id = $1", [user.id]);
    for (const table of WORKSPACE_TABLES) {
      const { rows } = await db.query(`select 1 from ${table} where workspace_id = $1`, [user.workspaceId]);
      expect(rows, table).toHaveLength(0);
    }
  });
});
