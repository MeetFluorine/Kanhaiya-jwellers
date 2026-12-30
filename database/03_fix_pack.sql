-- KJ fix pack 30 Dec 2026. Run once in Supabase SQL Editor (owner).
-- Safe to re-run. App code falls back gracefully until this is run.
alter table public.shop_settings add column if not exists timing text default 'Open daily 8 AM – 10 PM';
alter table public.invoices add column if not exists due_date date;
alter table public.invoice_items add column if not exists huid text;
alter table public.stock_items add column if not exists cost_price numeric(14,2);
alter table public.stock_items add column if not exists supplier text;
alter table public.stock_items add column if not exists location text;
alter table public.stock_items add column if not exists public_visible boolean not null default false;
alter table public.girvi add column if not exists phone text;
alter table public.girvi add column if not exists packet_no text;
alter table public.girvi add column if not exists purity text;
alter table public.girvi add column if not exists start_date date;
alter table public.gold_schemes add column if not exists phone text;
alter table public.gold_schemes add column if not exists start_date date;
alter table public.karigar_jobs add column if not exists purity text;
alter table public.karigar_jobs add column if not exists wastage_percent numeric(6,2);
alter table public.orders_repairs add column if not exists order_type text;
alter table public.orders_repairs add column if not exists item_weight_grams numeric(12,3);
-- One live customer per mobile (merge duplicates in Khata first; if
-- duplicates still exist this index creation is skipped, not fatal).
do $$ begin
  create unique index if not exists customers_phone_unique_live
    on public.customers (phone)
    where deleted_at is null and phone is not null and phone <> '';
exception when others then
  raise notice 'customers_phone_unique_live skipped: %', sqlerrm;
end $$;
