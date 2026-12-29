-- Kanhaiya Jewellers — RLS policies + grants (run AFTER schema.sql)
-- Project: kanhaiya-jewellers (ref hgpyuuvcokqksetnyntw) — confirm before running.
-- Model: anon reads ONLY public_rates. Authenticated users WITH a profiles row
-- (owner/staff) read/write shop data. No hard DELETE policies anywhere:
-- the app soft-deletes via deleted_at updates, so rows are always recoverable.

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where id = auth.uid())
$$;

-- ---- Grants (PostgREST roles) ----
grant select on public.public_rates to anon, authenticated;
grant select, insert, update on
  public.customers, public.stock_items, public.invoices, public.invoice_items,
  public.payments, public.girvi, public.gold_schemes, public.karigar_jobs,
  public.orders_repairs
  to authenticated;
grant select, update on public.shop_settings to authenticated;
grant select on public.profiles to authenticated;
grant select, insert on public.audit_log to authenticated;
grant usage, select on sequence public.audit_log_id_seq to authenticated;

-- ---- Profiles: user sees own row only ----
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for select to authenticated using (id = auth.uid());

-- ---- Shop settings: staff read, owner updates rates ----
drop policy if exists "staff read settings" on public.shop_settings;
create policy "staff read settings" on public.shop_settings
  for select to authenticated using (public.is_staff());
drop policy if exists "owner update settings" on public.shop_settings;
create policy "owner update settings" on public.shop_settings
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---- Shop data tables: staff select/insert/update, never delete ----
do $$
declare t text;
begin
  foreach t in array array['customers','stock_items','invoices','invoice_items',
                           'payments','girvi','gold_schemes','karigar_jobs','orders_repairs']
  loop
    execute format('drop policy if exists "staff select" on public.%I', t);
    execute format('create policy "staff select" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('drop policy if exists "staff insert" on public.%I', t);
    execute format('create policy "staff insert" on public.%I for insert to authenticated with check (public.is_staff())', t);
    execute format('drop policy if exists "staff update" on public.%I', t);
    execute format('create policy "staff update" on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;

-- ---- Audit log: staff read + append only ----
drop policy if exists "staff read audit" on public.audit_log;
create policy "staff read audit" on public.audit_log
  for select to authenticated using (public.is_staff());
drop policy if exists "staff insert audit" on public.audit_log;
create policy "staff insert audit" on public.audit_log
  for insert to authenticated with check (public.is_staff() and actor = auth.uid());

-- ---- Aggregate views (security_invoker: caller's RLS applies) ----
-- Khata summary so the app never pulls full invoice/payment history to sum.
create or replace view public.customer_khata_summary
with (security_invoker = true) as
select c.id as customer_id,
  coalesce((select sum(i.grand_total) from public.invoices i
            where i.customer_id = c.id and i.status = 'issued' and i.deleted_at is null), 0) as total_purchases,
  coalesce((select sum(p.amount) from public.payments p
            where p.customer_id = c.id and p.deleted_at is null), 0) as total_paid
from public.customers c
where c.deleted_at is null;
grant select on public.customer_khata_summary to authenticated;

create or replace view public.shop_totals
with (security_invoker = true) as
select count(*) as invoice_count,
  coalesce(sum(grand_total), 0) as total_sales,
  coalesce(sum(cgst_amount + sgst_amount), 0) as gst_collected
from public.invoices
where status = 'issued' and deleted_at is null;
grant select on public.shop_totals to authenticated;

-- ---- Storage: product-photos public read, staff write ----
drop policy if exists "public read product photos" on storage.objects;
create policy "public read product photos" on storage.objects
  for select to anon, authenticated using (bucket_id = 'product-photos');
drop policy if exists "staff upload product photos" on storage.objects;
create policy "staff upload product photos" on storage.objects
  for insert to authenticated with check (bucket_id = 'product-photos' and public.is_staff());
drop policy if exists "staff update product photos" on storage.objects;
create policy "staff update product photos" on storage.objects
  for update to authenticated using (bucket_id = 'product-photos' and public.is_staff());
drop policy if exists "staff delete product photos" on storage.objects;
create policy "staff delete product photos" on storage.objects
  for delete to authenticated using (bucket_id = 'product-photos' and public.is_staff());

-- ---- Service role grants (Edge Function customer-account) ----
-- Tables created via SQL Editor may not get default service_role grants on
-- newer projects; without these the Edge Function gets
-- "permission denied for table customers". Service role bypasses RLS, so
-- this is server-side only — never expose the secret key to the browser.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;

-- ---- Owner profile (run AFTER creating the owner Auth user) ----
-- Replace the email if needed; safe to re-run.
insert into public.profiles (id, full_name, role)
select id, 'Kanhaiya Kumar', 'owner' from auth.users
where email = 'kanhaiya.jwellers.kj@gmail.com'
on conflict (id) do update set role = 'owner', full_name = excluded.full_name;
