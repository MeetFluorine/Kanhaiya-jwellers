-- Kanhaiya Jewellers — gaps pack (31 Dec 2026)
-- Making % / Wastage % / Hallmark, Estimate, Old Gold Voucher, Cash Book.
-- Run in Supabase SQL Editor, project hgpyuuvcokqksetnyntw. Safe to re-run.

alter table public.invoice_items add column if not exists making_percent numeric(8,2) not null default 0;
alter table public.invoice_items add column if not exists wastage_percent numeric(8,2) not null default 0;
alter table public.invoice_items add column if not exists wastage_charge numeric(14,2) not null default 0;
alter table public.invoice_items add column if not exists hallmark_charge numeric(14,2) not null default 0;
alter table public.stock_items add column if not exists making_percent numeric(8,2) not null default 0;
alter table public.stock_items add column if not exists wastage_percent numeric(8,2) not null default 0;

create table if not exists public.estimates (
  id uuid primary key default gen_random_uuid(),
  estimate_no text not null unique,
  customer_name text, phone text,
  total numeric(14,2) not null default 0,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','converted','cancelled')),
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.old_gold_vouchers (
  id uuid primary key default gen_random_uuid(),
  voucher_no text not null unique,
  customer_id uuid references public.customers(id),
  customer_name text,
  weight_grams numeric(12,3), rate numeric(14,2),
  amount numeric(14,2) not null, balance numeric(14,2) not null,
  status text not null default 'active' check (status in ('active','redeemed','cancelled')),
  redeemed_invoice_id uuid references public.invoices(id),
  created_at timestamptz not null default now(), deleted_at timestamptz
);

create table if not exists public.cash_book (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null default current_date,
  kind text not null check (kind in ('in','out')),
  amount numeric(14,2) not null check (amount > 0),
  mode text not null default 'cash',
  note text,
  created_at timestamptz not null default now(), deleted_at timestamptz
);

alter table public.estimates enable row level security;
alter table public.old_gold_vouchers enable row level security;
alter table public.cash_book enable row level security;

grant select, insert, update on public.estimates, public.old_gold_vouchers, public.cash_book to authenticated;

do $$
declare t text;
begin
  foreach t in array array['estimates','old_gold_vouchers','cash_book']
  loop
    execute format('drop policy if exists "staff select" on public.%I', t);
    execute format('create policy "staff select" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('drop policy if exists "staff insert" on public.%I', t);
    execute format('create policy "staff insert" on public.%I for insert to authenticated with check (public.is_staff())', t);
    execute format('drop policy if exists "staff update" on public.%I', t);
    execute format('create policy "staff update" on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;
