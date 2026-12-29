-- Kanhaiya Jewellers and Bartan Dukan — Supabase schema (Phase 1)
-- Run in the CLIENT-OWNED Supabase project (SQL editor), after confirming project name.
-- Design rules: scoped/light queries, soft delete, audit trail, RLS on every table.
-- Browser uses publishable/anon key only. Never expose service-role key.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('owner','staff')),
  created_at timestamptz not null default now()
);

create table if not exists public.shop_settings (
  id int primary key default 1 check (id = 1),
  shop_name text not null default 'Kanhaiya Jewellers and Bartan Dukan',
  owner_name text not null default 'Kanhaiya Kumar',
  address text not null default 'Jaynagar Road, Ladniya (Madhubani), Bihar',
  gstin text not null default '10KAJPK4627L1ZH',
  whatsapp text not null default '9546544589',
  mobile2 text default '9572316690',
  rate_24k numeric(12,2), rate_22k numeric(12,2), rate_18k numeric(12,2), rate_silver numeric(12,2),
  rate_updated_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.shop_settings(id) values (1) on conflict (id) do nothing;

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  address text,
  public_token text not null unique default encode(gen_random_bytes(24),'hex'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists customers_phone_idx on public.customers(phone) where deleted_at is null;

create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null,
  category text not null check (category in ('gold','silver','diamond','utensil','other')),
  purity text, huid text, hsn text not null default '7113',
  weight_grams numeric(12,3), qty numeric(12,3) not null default 0,
  rate numeric(14,2) not null default 0, gst_percent numeric(5,2) not null default 3,
  photo_url text, created_at timestamptz not null default now(), deleted_at timestamptz
);
create index if not exists stock_category_idx on public.stock_items(category) where deleted_at is null;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique,
  customer_id uuid references public.customers(id),
  customer_name text not null, customer_phone text, customer_address text,
  taxable_amount numeric(14,2) not null, cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0, round_off numeric(8,2) not null default 0,
  grand_total numeric(14,2) not null, amount_paid numeric(14,2) not null default 0,
  balance_due numeric(14,2) generated always as (grand_total - amount_paid) stored,
  payment_mode text check (payment_mode in ('cash','upi','card','credit','mixed')),
  status text not null default 'issued' check (status in ('draft','issued','cancelled')),
  client_offline_id text unique, -- offline bill idempotency: same bill never syncs twice
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(), deleted_at timestamptz
);
create index if not exists invoices_created_idx on public.invoices(created_at desc) where deleted_at is null;
create index if not exists invoices_customer_idx on public.invoices(customer_id, created_at desc);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  stock_item_id uuid references public.stock_items(id),
  description text not null, hsn text not null, qty numeric(12,3) not null check (qty > 0),
  rate numeric(14,2) not null check (rate > 0), weight_grams numeric(12,3), purity text,
  making_charge numeric(14,2) not null default 0, gst_percent numeric(5,2) not null default 3,
  amount numeric(14,2) not null
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id),
  invoice_id uuid references public.invoices(id),
  amount numeric(14,2) not null check (amount > 0),
  mode text, note text, created_by uuid references auth.users(id),
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.girvi (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id), customer_name text not null,
  item_description text not null, weight_grams numeric(12,3),
  loan_amount numeric(14,2) not null, interest_percent_monthly numeric(6,2),
  due_date date, status text not null default 'active' check (status in ('active','released','overdue')),
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.gold_schemes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id), customer_name text not null,
  monthly_amount numeric(14,2) not null, months_total int not null, months_paid int not null default 0,
  next_due_date date, status text not null default 'active',
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.karigar_jobs (
  id uuid primary key default gen_random_uuid(),
  karigar_name text not null, work_description text not null,
  weight_given_grams numeric(12,3), weight_received_grams numeric(12,3),
  making_amount numeric(14,2), due_date date,
  status text not null default 'given' check (status in ('given','in_progress','received','paid')),
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.orders_repairs (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id), customer_name text not null, phone text,
  item_description text not null, advance_amount numeric(14,2) not null default 0,
  estimated_amount numeric(14,2), due_date date,
  status text not null default 'received' check (status in ('received','in_progress','ready','delivered')),
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid, action text not null, entity text not null, entity_id text,
  detail jsonb, created_at timestamptz not null default now()
);

-- Row Level Security: authenticated owner/staff only for shop data.
-- Public showroom reads only shop_settings rates via a narrow policy/view below.
alter table public.profiles enable row level security;
alter table public.shop_settings enable row level security;
alter table public.customers enable row level security;
alter table public.stock_items enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;
alter table public.girvi enable row level security;
alter table public.gold_schemes enable row level security;
alter table public.karigar_jobs enable row level security;
alter table public.orders_repairs enable row level security;
alter table public.audit_log enable row level security;

create or replace function public.is_owner() returns boolean language sql stable as $$
  select exists(select 1 from public.profiles where id = auth.uid() and role = 'owner')
$$;

-- Helper note: create policies per table in Supabase dashboard or uncomment pattern:
-- create policy "staff read" on public.customers for select to authenticated using (true);
-- create policy "staff write" on public.customers for insert to authenticated with check (true);
-- create policy "staff update" on public.customers for update to authenticated using (true);
-- Owner-only deletes/reports enforced in app + tighten policies before go-live.
-- Public rates view (no customer/stock data):
create or replace view public.public_rates as
  select shop_name, address, whatsapp, mobile2, rate_24k, rate_22k, rate_18k, rate_silver, rate_updated_at
  from public.shop_settings where id = 1;

-- Customer unique-link access: DO NOT open customers/invoices to anon.
-- Implement a Supabase Edge Function `customer-account` that accepts the long
-- public_token, looks it up with service role server-side, and returns ONLY that
-- customer's balance/purchases/payments/girvi/scheme. Rate-limit it.

-- ===== Egress/storage guardrails (added 29 Dec 2026, Store Issue lesson) =====
-- Thumbnail URL beside original; lists must select photo_thumb_url only.
alter table public.stock_items add column if not exists photo_thumb_url text;

-- Storage bucket for product photos (run once; or create in dashboard):
-- insert into storage.buckets (id, name, public) values ('product-photos','product-photos',true)
--   on conflict (id) do nothing;
-- Upload rules (enforced in app): original compressed <= ~100 KB (max 1200px),
-- thumbnail <= ~25 KB (max 400px), cacheControl '31536000', unique uuid file names.
-- Never store base64 photos in table rows.

-- Audit log growth control: review/rotate yearly (export then delete > 1 year).
-- create index if not exists audit_log_created_idx on public.audit_log(created_at desc);

-- Customer-account Edge Function MUST cap output: latest 50 invoices +
-- latest 50 payments for that one customer only, rate-limited by token/IP.
-- Backup export MUST be gzip-compressed; nightly full backup year-1 ~1 MB gz.
