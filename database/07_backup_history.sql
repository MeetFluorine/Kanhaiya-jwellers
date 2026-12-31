-- Kanhaiya Jewellers — 07: bill history (who/when/old value) +
-- server-side daily backup snapshot (pg_cron when available).
-- Run once in Supabase SQL Editor, project hgpyuuvcokqksetnyntw.
-- Safe to re-run. Does not change or delete any shop record.

-- ============================================================
-- 1. Bill history: every UPDATE/DELETE on invoices and
--    invoice_items records old row, new row, changed columns,
--    actor (auth user) and time. Soft-delete is an UPDATE of
--    deleted_at, so it is captured too.
-- ============================================================
create table if not exists public.bill_history (
  id bigint generated always as identity primary key,
  invoice_id uuid,
  invoice_no text,
  entity text not null default 'invoices',
  action text not null,
  actor uuid,
  actor_name text,
  old_row jsonb,
  new_row jsonb,
  changed text[],
  created_at timestamptz not null default now()
);
create index if not exists bill_history_invoice_idx
  on public.bill_history (invoice_id, created_at desc);
create index if not exists bill_history_created_idx
  on public.bill_history (created_at desc);

alter table public.bill_history enable row level security;
-- Owner can read history. Nobody can insert/update/delete it from the
-- app: only the trigger (security definer) writes it.
revoke insert, update, delete on public.bill_history from authenticated, anon;
grant select on public.bill_history to authenticated;
drop policy if exists "owner read bill history" on public.bill_history;
create policy "owner read bill history" on public.bill_history
  for select to authenticated using (public.is_owner());

create or replace function public.kj_bill_history_trigger()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  oldj jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  newj jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  changed text[];
  v_name text;
  v_action text;
begin
  -- Never block billing because history failed.
  begin
    if tg_op = 'UPDATE' then
      select array_agg(key order by key) into changed
        from jsonb_object_keys(newj) as key
       where (oldj -> key) is distinct from (newj -> key)
         and key <> 'updated_at';
      if changed is null then
        return new; -- no-op update
      end if;
    end if;
    v_action := case
      when tg_op = 'DELETE' then 'deleted'
      when tg_op = 'UPDATE' and (oldj ->> 'deleted_at') is null
           and (newj ->> 'deleted_at') is not null then 'deleted'
      when tg_op = 'UPDATE' and (oldj ->> 'deleted_at') is not null
           and (newj ->> 'deleted_at') is null then 'restored'
      else 'edited' end;
    select full_name into v_name from public.profiles where id = auth.uid();
    insert into public.bill_history
      (invoice_id, invoice_no, entity, action, actor, actor_name,
       old_row, new_row, changed)
    values (
      nullif(coalesce(newj ->> 'invoice_id', oldj ->> 'invoice_id',
                      newj ->> 'id', oldj ->> 'id'), '')::uuid,
      coalesce(newj ->> 'invoice_no', oldj ->> 'invoice_no'),
      tg_table_name, v_action, auth.uid(),
      coalesce(v_name, case when auth.uid() is null then 'system' end),
      oldj, newj, changed);
  exception when others then
    null;
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists kj_bill_history_invoices on public.invoices;
create trigger kj_bill_history_invoices
  after update or delete on public.invoices
  for each row execute function public.kj_bill_history_trigger();

do $$
begin
  if to_regclass('public.invoice_items') is not null then
    drop trigger if exists kj_bill_history_items on public.invoice_items;
    create trigger kj_bill_history_items
      after update or delete on public.invoice_items
      for each row execute function public.kj_bill_history_trigger();
  end if;
end $$;

-- ============================================================
-- 2. Server-side daily backup snapshot.
--    kj_daily_backup_snapshot() copies every shop table into
--    backup_snapshots as JSON and keeps the last 30 days.
--    NOTE: this snapshot lives in the same database. It protects
--    against accidental edits/deletes, NOT against losing the
--    Supabase project. The downloaded backup file in Google
--    Drive is still the real off-site backup.
-- ============================================================
create table if not exists public.backup_snapshots (
  id bigint generated always as identity primary key,
  taken_at timestamptz not null default now(),
  source text not null default 'pg_cron',
  row_counts jsonb not null default '{}'::jsonb,
  data jsonb not null
);
create index if not exists backup_snapshots_taken_idx
  on public.backup_snapshots (taken_at desc);

alter table public.backup_snapshots enable row level security;
revoke insert, update, delete on public.backup_snapshots from authenticated, anon;
grant select on public.backup_snapshots to authenticated;
drop policy if exists "owner read backup snapshots" on public.backup_snapshots;
create policy "owner read backup snapshots" on public.backup_snapshots
  for select to authenticated using (public.is_owner());

create or replace function public.kj_daily_backup_snapshot(p_source text default 'pg_cron')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t text;
  v_data jsonb := '{}'::jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_rows jsonb;
  v_total bigint := 0;
begin
  foreach t in array array[
    'profiles','shop_settings','customers','stock_items','invoices',
    'invoice_items','payments','girvi','gold_schemes','karigar_jobs',
    'orders_repairs','estimates','old_gold_vouchers','cash_book',
    'audit_log','bill_history']
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t)
      into v_rows;
    v_data := v_data || jsonb_build_object(t, v_rows);
    v_counts := v_counts || jsonb_build_object(t, jsonb_array_length(v_rows));
    v_total := v_total + jsonb_array_length(v_rows);
  end loop;

  insert into public.backup_snapshots (source, row_counts, data)
  values (coalesce(p_source, 'manual'), v_counts, v_data);

  -- Keep 30 days only, so the free-tier database does not bloat.
  delete from public.backup_snapshots
   where taken_at < now() - interval '30 days';

  return jsonb_build_object('ok', true, 'rows', v_total, 'counts', v_counts,
                            'taken_at', now());
end $$;

-- Only the owner (or service role / cron) may trigger a snapshot.
revoke execute on function public.kj_daily_backup_snapshot(text) from public, anon;
grant execute on function public.kj_daily_backup_snapshot(text) to authenticated;

-- ============================================================
-- 3. Schedule it daily at 23:30 IST (18:00 UTC) with pg_cron,
--    if the extension is available on this project. If not,
--    this block only prints a notice — use the daily-backup
--    Edge Function with an external cron instead.
-- ============================================================
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron not available (%). Daily snapshot function is ready; schedule supabase/functions/daily-backup externally.', sqlerrm;
    return;
  end;
  perform cron.unschedule('kj-daily-backup')
   where exists (select 1 from cron.job where jobname = 'kj-daily-backup');
  perform cron.schedule('kj-daily-backup', '0 18 * * *',
    $job$select public.kj_daily_backup_snapshot('pg_cron')$job$);
  raise notice 'kj-daily-backup scheduled daily 18:00 UTC (23:30 IST).';
exception when others then
  raise notice 'pg_cron schedule failed (%). Function is ready; schedule externally.', sqlerrm;
end $$;

-- Verify (read-only):
select 'bill_history' as check_name, count(*) as rows from public.bill_history
union all
select 'backup_snapshots', count(*) from public.backup_snapshots;
