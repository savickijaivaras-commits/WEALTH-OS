-- Bitcoin ir pensijų fondų vertė momentinėse kopijose: jų kitimui apžvalgos kortelėse.
-- NULL – kopija įrašyta anksčiau, nei atsirado stulpelis; vertė nežinoma, o ne nulis.
alter table public.portfolio_snapshots
  add column bitcoin_value public.money_amount,
  add column pension_value public.money_amount;
