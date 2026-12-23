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
