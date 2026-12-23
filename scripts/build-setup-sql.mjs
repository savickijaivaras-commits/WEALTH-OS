// Sujungia supabase/migrations į vieną failą, kurį galima įklijuoti į Supabase SQL Editor.
// Paleisti pakeitus migracijas: npm run db:setup-file
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../supabase/migrations/", import.meta.url);
const migrations = readdirSync(dir)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => {
    const [, version, name] = /^(\d+)_(.+)\.sql$/.exec(file);
    return { version, name, sql: readFileSync(new URL(file, dir), "utf8").trim() };
  });

const values = migrations.map(({ version, name }) => `  ('${version}', '${name}')`).join(",\n");

writeFileSync(
  new URL("../supabase/setup.sql", import.meta.url),
  `-- WEALTH OS: visa duomenų bazė naujam Supabase projektui.
-- Supabase → SQL Editor → New query → įklijuokite visą failą → Run.
-- Viskas vykdoma viena transakcija: įvykus klaidai, duomenų bazėje niekas nepasikeičia.
-- Failas sugeneruotas iš supabase/migrations; ranka nekeiskite.

begin;

-- Ta pati migracijų istorija, kurią naudoja Supabase CLI, todėl vėlesnis
-- „supabase db push" šių migracijų nebekartos.
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key);
alter table supabase_migrations.schema_migrations add column if not exists statements text[];
alter table supabase_migrations.schema_migrations add column if not exists name text;

do $setup$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '${migrations[0].version}') then
    raise exception 'WEALTH OS duomenų bazė jau paruošta. Nieko nepakeista.';
  end if;
end $setup$;

${migrations.map(({ version, name, sql }) => `-- ===== ${version}_${name} =====\n\n${sql}`).join("\n\n")}

insert into supabase_migrations.schema_migrations (version, name) values
${values};

commit;

select 'WEALTH OS duomenų bazė paruošta' as rezultatas;
`,
);
