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
