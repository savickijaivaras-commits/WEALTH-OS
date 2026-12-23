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
