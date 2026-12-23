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
