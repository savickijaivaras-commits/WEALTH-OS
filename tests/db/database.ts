import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");

/** Minimali Supabase aplinka: tos pačios rolės, auth.users ir auth.uid(). Toliau – tikros migracijos. */
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- Numatytosios Supabase teisės: migracijos turi jas atimti pačios.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`;

export async function createDatabase(): Promise<PGlite> {
  const db = await PGlite.create();
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync(MIGRATIONS).sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
  return db;
}

export interface TestUser {
  id: string;
  workspaceId: string;
}

export async function createUser(db: PGlite, id: string): Promise<TestUser> {
  await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [
    id,
    JSON.stringify({ full_name: "Testas" }),
  ]);
  const { rows } = await db.query<{ workspace_id: string }>(
    "select workspace_id from public.workspace_members where user_id = $1",
    [id],
  );
  return { id, workspaceId: rows[0]!.workspace_id };
}

/** Vykdo užklausas taip, kaip PostgREST: rolė + JWT claims vienoje transakcijoje. */
export function as<T>(
  db: PGlite,
  role: "anon" | "authenticated",
  userId: string | null,
  run: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role } : { role }),
    ]);
    await tx.exec(`set local role ${role}`);
    return run(tx);
  });
}
