-- WEALTH OS: visa duomenų bazė naujam Supabase projektui.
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
  if exists (select 1 from supabase_migrations.schema_migrations where version = '20261223000100') then
    raise exception 'WEALTH OS duomenų bazė jau paruošta. Nieko nepakeista.';
  end if;
end $setup$;

-- ===== 20261223000100_core =====

-- WEALTH OS: bendri tipai, vartotojai ir workspace modelis.

create schema if not exists private;
revoke all on schema private from public;

-- NaN Postgres'e yra „didesnis" už bet kurį skaičių, todėl CHECK (x > 0) jo nesulaiko.
create domain public.money_amount as numeric(24, 8) check (value <> 'NaN'::numeric);
create domain public.asset_quantity as numeric(38, 18) check (value <> 'NaN'::numeric);
create domain public.fx_rate as numeric(24, 12) check (value <> 'NaN'::numeric and value > 0);
create domain public.currency_code as text check (value ~ '^[A-Z]{3}$');

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  base_currency public.currency_code not null default 'EUR',
  -- V1 palaiko tik vidutinę svertinę savikainą; kitas metodas pridedamas išplėtus CHECK.
  cost_basis_method text not null default 'WEIGHTED_AVERAGE'
    check (cost_basis_method in ('WEIGHTED_AVERAGE')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspaces_created_by_idx on public.workspaces (created_by);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'VIEWER' check (role in ('OWNER', 'EDITOR', 'VIEWER')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

-- Narystės funkcijos. SECURITY DEFINER būtinas, kad workspace_members RLS
-- politika nekviestų pati savęs. Jos grąžina tik prisijungusio vartotojo duomenis.
create function private.my_workspaces() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select workspace_id from public.workspace_members where user_id = (select auth.uid())
$$;

create function private.my_writable_workspaces() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select workspace_id from public.workspace_members
  where user_id = (select auth.uid()) and role in ('OWNER', 'EDITOR')
$$;

create function private.my_owned_workspaces() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select workspace_id from public.workspace_members
  where user_id = (select auth.uid()) and role = 'OWNER'
$$;

-- Naujas vartotojas gauna profilį, asmeninį workspace ir OWNER narystę.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_workspace_id uuid;
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), ''));

  insert into public.workspaces (name, created_by)
  values ('Mano turtas', new.id)
  returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace_id, new.id, 'OWNER');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Ištrynus paskutinį narį, finansiniai duomenys nelieka be savininko.
create function private.delete_empty_workspace() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.workspaces w
  where w.id = old.workspace_id
    and not exists (select 1 from public.workspace_members m where m.workspace_id = w.id);
  return null;
end $$;

create trigger workspace_members_cleanup after delete on public.workspace_members
  for each row execute function private.delete_empty_workspace();

-- ===== 20261223000200_finance =====

-- WEALTH OS: finansinės lentelės.
-- Sudėtiniai FK (workspace_id, x_id) garantuoja, kad įrašas negali rodyti
-- į kito workspace sąskaitą ar turtą, net jei žinomas jo UUID.
-- NO ACTION DEFERRED: sąskaitos su operacijomis ištrinti negalima, bet viso
-- workspace trynimas kaskadomis veikia.

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  type text not null check (type in ('BROKERAGE', 'BANK', 'CRYPTO', 'PENSION', 'CASH', 'OTHER')),
  institution text check (char_length(institution) <= 120),
  currency public.currency_code not null,
  -- true: pinigų likutis skaičiuojamas iš operacijų (nuo paskutinio rankinio likučio).
  -- false: rodomas tik rankiniu būdu įvestas likutis.
  track_cash boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, name)
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  type text not null check (type in ('STOCK', 'ETF', 'BITCOIN', 'CRYPTO', 'PENSION_FUND')),
  symbol text not null check (symbol = upper(btrim(symbol)) and char_length(symbol) between 1 and 40),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  currency public.currency_code not null,
  isin text check (isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, symbol)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null,
  asset_id uuid,
  type text not null
    check (type in ('BUY', 'SELL', 'DEPOSIT', 'WITHDRAWAL', 'DIVIDEND', 'FEE', 'ADJUSTMENT')),
  trade_date date not null,
  quantity public.asset_quantity,
  price public.money_amount,
  amount public.money_amount,
  currency public.currency_code not null,
  fee public.money_amount not null default 0 check (fee >= 0),
  tax public.money_amount not null default 0 check (tax >= 0),
  -- 1 operacijos valiutos vienetas = fx_rate bazinės valiutos vienetų operacijos dieną.
  fx_rate public.fx_rate not null default 1,
  note text check (char_length(note) <= 500),
  import_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, account_id) references public.accounts (workspace_id, id)
    deferrable initially deferred,
  foreign key (workspace_id, asset_id) references public.assets (workspace_id, id)
    deferrable initially deferred,
  unique (workspace_id, import_key),
  constraint transactions_shape check (
    case type
      when 'BUY' then asset_id is not null and quantity is not null and quantity > 0
        and price is not null and price >= 0 and amount is null and tax = 0
      when 'SELL' then asset_id is not null and quantity is not null and quantity > 0
        and price is not null and price >= 0 and amount is null and tax = 0
      when 'DEPOSIT' then asset_id is null and quantity is null and price is null
        and amount is not null and amount > 0 and tax = 0
      when 'WITHDRAWAL' then asset_id is null and quantity is null and price is null
        and amount is not null and amount > 0 and tax = 0
      when 'DIVIDEND' then asset_id is not null and quantity is null and price is null
        and amount is not null and amount > 0 and fee + tax <= amount
      when 'FEE' then quantity is null and price is null
        and amount is not null and amount > 0 and fee = 0 and tax = 0
      when 'ADJUSTMENT' then price is null and fee = 0 and tax = 0 and (
        (asset_id is not null and quantity is not null and quantity <> 0)
        or (asset_id is null and quantity is null and amount is not null and amount <> 0)
      )
      else false
    end
  )
);
create index transactions_workspace_date_idx on public.transactions (workspace_id, trade_date, seq);
create index transactions_position_idx on public.transactions (workspace_id, account_id, asset_id, trade_date);
create index transactions_asset_idx on public.transactions (workspace_id, asset_id);

create table public.asset_prices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  asset_id uuid not null,
  price public.money_amount not null check (price >= 0),
  currency public.currency_code not null,
  price_date date not null,
  -- 'MANUAL' arba MarketDataProvider.id
  source text not null default 'MANUAL' check (char_length(source) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, asset_id) references public.assets (workspace_id, id) on delete cascade,
  unique (asset_id, price_date)
);
create index asset_prices_workspace_idx on public.asset_prices (workspace_id, asset_id, price_date desc);

-- Dividendų žurnalas. Jį pildo trigeris iš DIVIDEND operacijų (vienas tiesos šaltinis).
create table public.dividends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  transaction_id uuid not null unique references public.transactions (id) on delete cascade,
  asset_id uuid not null,
  account_id uuid not null,
  pay_date date not null,
  gross_amount public.money_amount not null check (gross_amount > 0),
  tax_amount public.money_amount not null default 0 check (tax_amount >= 0),
  fee_amount public.money_amount not null default 0 check (fee_amount >= 0),
  net_amount numeric(24, 8) generated always as (gross_amount - tax_amount - fee_amount) stored,
  currency public.currency_code not null,
  fx_rate public.fx_rate not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, asset_id) references public.assets (workspace_id, id)
    deferrable initially deferred,
  foreign key (workspace_id, account_id) references public.accounts (workspace_id, id)
    deferrable initially deferred
);
create index dividends_workspace_idx on public.dividends (workspace_id, pay_date desc);
create index dividends_asset_idx on public.dividends (workspace_id, asset_id);
create index dividends_account_idx on public.dividends (workspace_id, account_id);

-- Rankiniu būdu patvirtintas likutis as_of dienos pabaigoje.
create table public.cash_balances (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null,
  currency public.currency_code not null,
  balance public.money_amount not null,
  as_of date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, account_id) references public.accounts (workspace_id, id) on delete cascade,
  unique (account_id, currency, as_of)
);
create index cash_balances_workspace_idx on public.cash_balances (workspace_id, account_id, as_of desc);

-- Pensijų fondo pozicijos duomenys. Vienetai ir savikaina gaunami iš operacijų,
-- todėl čia jie nedubliuojami.
create table public.pension_positions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  asset_id uuid not null unique,
  pillar text not null check (pillar in ('II', 'III', 'OTHER')),
  manager text check (char_length(manager) <= 120),
  joined_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, asset_id) references public.assets (workspace_id, id) on delete cascade
);
create index pension_positions_workspace_idx on public.pension_positions (workspace_id, asset_id);

create table public.other_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category text not null
    check (category in ('REAL_ESTATE', 'VEHICLE', 'PRECIOUS_METAL', 'BUSINESS', 'LOAN_GIVEN', 'OTHER')),
  value public.money_amount not null check (value >= 0),
  currency public.currency_code not null,
  valued_at date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index other_assets_workspace_idx on public.other_assets (workspace_id);

create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category text not null check (category in ('MORTGAGE', 'LOAN', 'CREDIT_CARD', 'OTHER')),
  balance public.money_amount not null check (balance >= 0),
  currency public.currency_code not null,
  interest_rate numeric(7, 4) check (interest_rate >= 0 and interest_rate <> 'NaN'::numeric),
  as_of date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index liabilities_workspace_idx on public.liabilities (workspace_id);

-- 1 from_currency = rate to_currency
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  from_currency public.currency_code not null,
  to_currency public.currency_code not null,
  rate public.fx_rate not null,
  rate_date date not null,
  source text not null default 'MANUAL' check (char_length(source) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_currency <> to_currency),
  unique (workspace_id, from_currency, to_currency, rate_date)
);

create table public.portfolio_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  snapshot_date date not null,
  base_currency public.currency_code not null,
  net_worth public.money_amount not null,
  portfolio_value public.money_amount not null,
  invested_capital public.money_amount not null,
  cash_value public.money_amount not null,
  other_assets_value public.money_amount not null,
  liabilities_value public.money_amount not null,
  unrealized_pnl public.money_amount not null,
  realized_pnl public.money_amount not null,
  total_return public.money_amount not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, snapshot_date)
);

-- Naujausia kaina / kursas. security_invoker: galioja skaitančio vartotojo RLS.
create view public.latest_asset_prices with (security_invoker = true) as
  select distinct on (asset_id) workspace_id, asset_id, price, currency, price_date, source, updated_at
  from public.asset_prices
  order by asset_id, price_date desc;

create view public.latest_exchange_rates with (security_invoker = true) as
  select distinct on (workspace_id, from_currency, to_currency)
    workspace_id, from_currency, to_currency, rate, rate_date, source, updated_at
  from public.exchange_rates
  order by workspace_id, from_currency, to_currency, rate_date desc;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'workspaces', 'workspace_members', 'accounts', 'assets', 'transactions',
    'asset_prices', 'dividends', 'cash_balances', 'pension_positions', 'other_assets',
    'liabilities', 'exchange_rates', 'portfolio_snapshots'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function private.set_updated_at()', t);
  end loop;
end $$;

-- ===== 20261223000300_integrity =====

-- WEALTH OS: verslo taisyklės, kurių negalima apeiti kreipiantis tiesiai į API.

-- Negalima parduoti daugiau, nei turima sąskaitoje bet kurią istorijos dieną.
-- Dienos viduje pirma eina didinančios operacijos (taip pat rikiuoja lib/finance).
create function private.assert_no_oversell() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ws uuid;
  bad record;
begin
  -- Užraktas apsaugo nuo dviejų lygiagrečių pardavimų.
  for ws in select distinct workspace_id from changed_rows order by 1 loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(ws::text, 0));
  end loop;

  select a.symbol, r.trade_date into bad
  from (
    select t.asset_id, t.trade_date,
      sum(case when t.type = 'SELL' then -t.quantity else t.quantity end) over (
        partition by t.workspace_id, t.account_id, t.asset_id
        order by t.trade_date,
          case when t.type = 'SELL' or t.quantity < 0 then 1 else 0 end,
          t.seq
      ) as running
    from public.transactions t
    where t.type in ('BUY', 'SELL', 'ADJUSTMENT')
      and (t.workspace_id, t.account_id, t.asset_id) in (
        select c.workspace_id, c.account_id, c.asset_id from changed_rows c where c.asset_id is not null
      )
  ) r
  join public.assets a on a.id = r.asset_id
  where r.running < 0
  order by r.trade_date
  limit 1;

  if found then
    raise exception 'OVERSELL:%:%', bad.symbol, bad.trade_date using errcode = 'P0001';
  end if;
  return null;
end $$;

create trigger transactions_oversell_insert after insert on public.transactions
  referencing new table as changed_rows
  for each statement execute function private.assert_no_oversell();
create trigger transactions_oversell_delete after delete on public.transactions
  referencing old table as changed_rows
  for each statement execute function private.assert_no_oversell();
-- Keičiant operaciją gali pasikeisti sąskaita ar turtas, todėl tikrinama ir sena, ir nauja pozicija.
create trigger transactions_oversell_update_new after update on public.transactions
  referencing new table as changed_rows
  for each statement execute function private.assert_no_oversell();
create trigger transactions_oversell_update_old after update on public.transactions
  referencing old table as changed_rows
  for each statement execute function private.assert_no_oversell();

create function private.sync_dividend() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.type <> 'DIVIDEND' then
    delete from public.dividends where transaction_id = new.id;
    return null;
  end if;
  insert into public.dividends
    (workspace_id, transaction_id, asset_id, account_id, pay_date, gross_amount, tax_amount, fee_amount, currency, fx_rate)
  values
    (new.workspace_id, new.id, new.asset_id, new.account_id, new.trade_date, new.amount, new.tax, new.fee, new.currency, new.fx_rate)
  on conflict (transaction_id) do update set
    workspace_id = excluded.workspace_id, asset_id = excluded.asset_id, account_id = excluded.account_id,
    pay_date = excluded.pay_date, gross_amount = excluded.gross_amount, tax_amount = excluded.tax_amount,
    fee_amount = excluded.fee_amount, currency = excluded.currency, fx_rate = excluded.fx_rate;
  return null;
end $$;

create trigger transactions_sync_dividend after insert or update on public.transactions
  for each row execute function private.sync_dividend();

-- Operacijų fx_rate išreikštas bazine valiuta, todėl jos keisti po pirmų įrašų negalima.
create function private.lock_base_currency() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.base_currency <> old.base_currency and (
    exists (select 1 from public.transactions where workspace_id = old.id)
    or exists (select 1 from public.portfolio_snapshots where workspace_id = old.id)
  ) then
    raise exception 'BASE_CURRENCY_LOCKED' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger workspaces_lock_base_currency before update of base_currency on public.workspaces
  for each row execute function private.lock_base_currency();

-- ===== 20261223000400_rls =====

-- WEALTH OS: teisės ir Row Level Security.
-- anon negauna nieko; authenticated mato tik savo workspace eilutes.

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.my_workspaces(), private.my_writable_workspaces(),
  private.my_owned_workspaces() to authenticated;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.dividends enable row level security;

grant select, update on public.profiles to authenticated;
create policy "select own" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.workspaces to authenticated;
grant update (name, base_currency) on public.workspaces to authenticated;
create policy "members select" on public.workspaces for select to authenticated
  using (id in (select private.my_workspaces()));
create policy "owners update" on public.workspaces for update to authenticated
  using (id in (select private.my_owned_workspaces()))
  with check (id in (select private.my_owned_workspaces()));

-- Narystės per API tik skaitomos. Kvietimų srautas (su kviečiamojo sutikimu) bus
-- atskira funkcija; kitaip bet kas galėtų įtraukti svetimą vartotoją į savo workspace.
grant select on public.workspace_members to authenticated;
create policy "members select" on public.workspace_members for select to authenticated
  using (workspace_id in (select private.my_workspaces()));

-- Dividendus rašo tik trigeris.
grant select on public.dividends to authenticated;
create policy "members select" on public.dividends for select to authenticated
  using (workspace_id in (select private.my_workspaces()));

do $$
declare t text;
begin
  foreach t in array array[
    'accounts', 'assets', 'transactions', 'asset_prices', 'cash_balances', 'pension_positions',
    'other_assets', 'liabilities', 'exchange_rates', 'portfolio_snapshots'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "members select" on public.%I for select to authenticated
      using (workspace_id in (select private.my_workspaces()))', t);
    execute format('create policy "editors insert" on public.%I for insert to authenticated
      with check (workspace_id in (select private.my_writable_workspaces()))', t);
    execute format('create policy "editors update" on public.%I for update to authenticated
      using (workspace_id in (select private.my_writable_workspaces()))
      with check (workspace_id in (select private.my_writable_workspaces()))', t);
    execute format('create policy "editors delete" on public.%I for delete to authenticated
      using (workspace_id in (select private.my_writable_workspaces()))', t);
  end loop;
end $$;

grant select on public.latest_asset_prices, public.latest_exchange_rates to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;

-- ===== 20261223000500_snapshot_breakdown =====

-- Bitcoin ir pensijų fondų vertė momentinėse kopijose: jų kitimui apžvalgos kortelėse.
-- NULL – kopija įrašyta anksčiau, nei atsirado stulpelis; vertė nežinoma, o ne nulis.
alter table public.portfolio_snapshots
  add column bitcoin_value public.money_amount,
  add column pension_value public.money_amount;

-- ===== 20261229000100_other_asset_purchase =====

-- Kito turto pirkimo duomenys pelnui parodyti. NULL – pirkimo suma ar data nežinoma, o ne nulis.
-- Pirkimo suma laikoma ta pačia valiuta kaip ir vertė.
alter table public.other_assets
  add column purchase_cost public.money_amount check (purchase_cost >= 0),
  add column purchased_at date,
  add column note text check (char_length(note) <= 500);

-- Įvertinimų istorija: viena vertė per dieną. Rašo tik trigeris, programa ją tik skaito.
create table public.other_asset_values (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  other_asset_id uuid not null references public.other_assets (id) on delete cascade,
  value public.money_amount not null check (value >= 0),
  currency public.currency_code not null,
  value_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (other_asset_id, value_date)
);
create index other_asset_values_workspace_idx on public.other_asset_values (workspace_id, value_date);
create trigger set_updated_at before update on public.other_asset_values
  for each row execute function private.set_updated_at();

create function private.record_other_asset_value() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Datą pakeitus į ankstesnę, vėlesni įvertinimai buvo klaida.
  delete from public.other_asset_values where other_asset_id = new.id and value_date > new.valued_at;
  insert into public.other_asset_values (workspace_id, other_asset_id, value, currency, value_date)
  values (new.workspace_id, new.id, new.value, new.currency, new.valued_at)
  on conflict (other_asset_id, value_date) do update set
    workspace_id = excluded.workspace_id, value = excluded.value, currency = excluded.currency;
  return null;
end $$;
revoke execute on function private.record_other_asset_value() from public, anon, authenticated;

create trigger other_assets_record_value
  after insert or update of value, currency, valued_at, workspace_id on public.other_assets
  for each row execute function private.record_other_asset_value();

insert into public.other_asset_values (workspace_id, other_asset_id, value, currency, value_date)
  select workspace_id, id, value, currency, valued_at from public.other_assets;

revoke all on public.other_asset_values from anon, authenticated;
alter table public.other_asset_values enable row level security;
grant select on public.other_asset_values to authenticated;
grant select, insert, update, delete on public.other_asset_values to service_role;
create policy "members select" on public.other_asset_values for select to authenticated
  using (workspace_id in (select private.my_workspaces()));

insert into supabase_migrations.schema_migrations (version, name) values
  ('20261223000100', 'core'),
  ('20261223000200', 'finance'),
  ('20261223000300', 'integrity'),
  ('20261223000400', 'rls'),
  ('20261223000500', 'snapshot_breakdown'),
  ('20261229000100', 'other_asset_purchase');

commit;

select 'WEALTH OS duomenų bazė paruošta' as rezultatas;
