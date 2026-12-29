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
