-- Kito turto pirkimo duomenys pelnui parodyti. NULL – pirkimo suma ar data nežinoma, o ne nulis.
-- Pirkimo suma laikoma ta pačia valiuta kaip ir vertė.
alter table public.other_assets
  add column purchase_cost public.money_amount check (purchase_cost >= 0),
  add column purchased_at date,
  add column note text check (char_length(note) <= 500);
