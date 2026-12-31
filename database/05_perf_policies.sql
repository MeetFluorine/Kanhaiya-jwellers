-- Kanhaiya Jewellers — performance + new-table policies (31 Dec 2026)
-- Run in Supabase SQL Editor, project hgpyuuvcokqksetnyntw. Safe to re-run.
-- WHY: dashboard load was slow/failing because (1) most tables had no
-- created_at index, so every "latest 50" list seq-scanned + sorted;
-- (2) customer_khata_summary ran a correlated subquery per customer and
-- payments had no customer_id index; (3) the condensed 04 run omitted the
-- RLS policy block, so estimates/old_gold_vouchers/cash_book had RLS on
-- with NO policies = staff reads return empty, inserts are denied.

-- ---- 1. Indexes for every dashboard list (order by created_at desc) ----
create index if not exists customers_created_idx   on public.customers(created_at desc);
create index if not exists stock_created_idx       on public.stock_items(created_at desc);
create index if not exists stock_huid_idx          on public.stock_items(huid) where huid is not null;
create index if not exists invoices_created_all_idx on public.invoices(created_at desc);
create index if not exists invoice_items_invoice_idx on public.invoice_items(invoice_id);
create index if not exists payments_created_idx    on public.payments(created_at desc);
create index if not exists payments_customer_idx   on public.payments(customer_id) where deleted_at is null;
create index if not exists payments_invoice_idx    on public.payments(invoice_id) where deleted_at is null;
create index if not exists girvi_created_idx       on public.girvi(created_at desc);
create index if not exists girvi_customer_idx      on public.girvi(customer_id);
create index if not exists schemes_created_idx     on public.gold_schemes(created_at desc);
create index if not exists schemes_customer_idx    on public.gold_schemes(customer_id);
create index if not exists karigar_created_idx     on public.karigar_jobs(created_at desc);
create index if not exists orders_created_idx      on public.orders_repairs(created_at desc);
create index if not exists orders_customer_idx     on public.orders_repairs(customer_id);
create index if not exists audit_created_idx       on public.audit_log(created_at desc);
create index if not exists estimates_created_idx   on public.estimates(created_at desc);
create index if not exists vouchers_created_idx    on public.old_gold_vouchers(created_at desc);
create index if not exists vouchers_customer_idx   on public.old_gold_vouchers(customer_id);
create index if not exists cashbook_created_idx    on public.cash_book(created_at desc);
create index if not exists cashbook_entry_date_idx on public.cash_book(entry_date desc);

-- ---- 2. Khata summary: one aggregate join instead of per-customer subqueries ----
create or replace view public.customer_khata_summary
with (security_invoker = true) as
select c.id as customer_id,
  coalesce(i.total_purchases, 0) as total_purchases,
  coalesce(p.total_paid, 0) as total_paid
from public.customers c
left join (select customer_id, sum(grand_total) as total_purchases
           from public.invoices
           where status = 'issued' and deleted_at is null
           group by customer_id) i on i.customer_id = c.id
left join (select customer_id, sum(amount) as total_paid
           from public.payments
           where deleted_at is null
           group by customer_id) p on p.customer_id = c.id
where c.deleted_at is null;
grant select on public.customer_khata_summary to authenticated;

-- ---- 3. New tables: grants + staff policies (the block the condensed
--         04_gaps_pack run skipped — without this, cash book / vouchers /
--         estimates silently return nothing and inserts fail) ----
grant select, insert, update on public.estimates, public.old_gold_vouchers, public.cash_book to authenticated;

do $$
declare t text;
begin
  foreach t in array array['estimates','old_gold_vouchers','cash_book']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "staff select" on public.%I', t);
    execute format('create policy "staff select" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('drop policy if exists "staff insert" on public.%I', t);
    execute format('create policy "staff insert" on public.%I for insert to authenticated with check (public.is_staff())', t);
    execute format('drop policy if exists "staff update" on public.%I', t);
    execute format('create policy "staff update" on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;

-- ---- 4. Verify (optional): policies present on the 3 new tables ----
-- select tablename, policyname, cmd from pg_policies
-- where schemaname = 'public'
--   and tablename in ('estimates','old_gold_vouchers','cash_book')
-- order by tablename, cmd;
