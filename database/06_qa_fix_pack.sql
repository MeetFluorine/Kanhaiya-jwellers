-- Kanhaiya Jewellers — QA fix pack (31 Dec 2026, senior QA report)
-- Project: kanhaiya-jewellers (ref hgpyuuvcokqksetnyntw) — CONFIRM the
-- project name/ref in the Supabase dashboard before running. Run AFTER
-- schema.sql, 02_rls_policies.sql, 03_fix_pack.sql, 04_gaps_pack.sql and
-- 05_perf_policies.sql. Safe to re-run (idempotent): every block checks
-- for existing objects/data first and RAISEs a NOTICE instead of failing
-- where existing rows would violate a new rule. Read the NOTICEs in the
-- SQL Editor output — a "SKIPPED constraint" notice means dirty rows
-- must be cleaned, then this file re-run.
--
-- What this fixes (QA report rows):
--   * Invoice number two devices / stale tab  -> server sequence +
--     next_invoice_no() / invoice_no_preview(); save_bill() allocates.
--   * Bill save atomicity / silent loss       -> save_bill(payload) RPC:
--     ONE transaction (customer, invoice, items, conditional stock
--     decrement, payments, voucher redeem/credit), idempotent on
--     client_offline_id (replay returns the existing bill, never a
--     duplicate, never a silent drop).
--   * Voucher partial use / double use        -> guarded balance
--     decrement inside save_bill; redeemed only when balance hits 0.
--   * Negative split payment / exchange       -> rejected in save_bill
--     and by CHECK constraints.
--   * DB check constraints                    -> added NOT VALID then
--     VALIDATEd, only where no existing row violates them.
--   * Staff = owner at DB level               -> owner-only guard
--     trigger on protected columns (soft-delete, totals, customer
--     token, voucher balance, ...). Staff can still bill, receive
--     khata payments, edit stock/customers and update statuses.
--   * Backup failing on invoice_items         -> created_at added +
--     backfilled from the parent invoice.
--   * Audit trail forgeable / no actor        -> DB audit trigger
--     (actor = auth.uid(), changed column NAMES only — never row
--     contents, so customer tokens/PII are never copied into the log).
--   * Service-role over-granted               -> SELECT-only on the
--     tables the customer-account Edge Function reads.
--   * Edge Function totals truncating at 1000 -> customer_account_
--     totals() aggregate RPC (service_role only).
--
-- MANUAL dashboard steps this SQL cannot do (do them the same day):
--   1. DISABLE PUBLIC SIGNUP (QA: disable_signup:false): Dashboard ->
--      Authentication -> Sign In / Providers -> Email -> turn OFF
--      "Allow new users to sign up". (Auth config is not settable from
--      the SQL Editor; do not hand-edit the auth schema.) Also raise
--      the minimum password length to 10-12 there and enable MFA for
--      the owner account if available on the plan.
--   2. STORAGE PRIVACY (QA: anon can read every product photo): the
--      product-photos bucket is public and the 02 policy lets anon
--      read ALL objects, including photos of stock with
--      public_visible=false. Making the bucket private breaks the
--      public collection image URLs, so it needs the app change to
--      signed URLs first — see the commented policy at the end of
--      this file. Until then: only upload photos that are safe to be
--      public, and never upload customer/girvi documents to it.
--   3. BACKUP is a client-side export: staff SELECT is required for
--      billing, so the DB cannot make backup owner-only without
--      breaking staff billing. Hide Reports/Settings from staff in
--      the UI (owner-only menu) and treat any staff login as able to
--      read shop data.
--
-- CLIENT CONTRACT for save_bill (parent integration):
--   POST /rest/v1/rpc/save_bill  body { "payload": { invoice: {...},
--   newCustomer: {...} | null } } — exactly the existing offline-queue
--   payload shape. invoice.offlineId is REQUIRED (idempotency key).
--   The server assigns the invoice number; the response
--   { invoice_id, invoice_no, customer_id, customer_token,
--     already_saved, renumbered, provisional_no, voucher_credit_no,
--     voucher_balance_after }
--   MUST be adopted by the client (replace the provisional KJ- number
--   everywhere, including the WhatsApp link) — renumbered=true means
--   the printed/provisional number changed. Do NOT call
--   next_invoice_no() and then save_bill() for the same bill (that
--   burns a number and creates a gap); use invoice_no_preview() for
--   display only.

-- =====================================================================
-- 1. invoice_items.created_at (backup export orders by created_at)
-- =====================================================================
alter table public.invoice_items add column if not exists created_at timestamptz;
update public.invoice_items ii
   set created_at = i.created_at
  from public.invoices i
 where i.id = ii.invoice_id and ii.created_at is null;
update public.invoice_items set created_at = now() where created_at is null;
alter table public.invoice_items alter column created_at set default now();
do $$
begin
  if not exists (select 1 from public.invoice_items where created_at is null) then
    execute 'alter table public.invoice_items alter column created_at set not null';
  else
    raise notice 'invoice_items.created_at left nullable: null rows remain';
  end if;
end $$;
create index if not exists invoice_items_created_idx
  on public.invoice_items (created_at);

-- =====================================================================
-- 2. Role helpers (security definer + fixed search_path; schema.sql's
--    is_owner() had neither)
-- =====================================================================
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and role = 'owner')
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid())
$$;
revoke execute on function public.is_owner() from public, anon;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.is_staff() to authenticated;

-- =====================================================================
-- 3. Server invoice numbering (sequence seeded past every existing
--    KJ- number, so the first server number never collides)
-- =====================================================================
create sequence if not exists public.kj_invoice_no_seq start with 1001;
do $$
declare v_max bigint; v_last bigint; v_called boolean;
begin
  select coalesce(max(substring(invoice_no from '([0-9]+)$')::bigint), 1000)
    into v_max
    from public.invoices
   where invoice_no ~ '[0-9]+$'
     and length(substring(invoice_no from '([0-9]+)$')) <= 12;
  select last_value, is_called into v_last, v_called
    from public.kj_invoice_no_seq;
  -- Never move the sequence backwards on re-run.
  perform setval('public.kj_invoice_no_seq',
                 greatest(v_max, case when v_called then v_last
                                      else v_last - 1 end, 1000), true);
end $$;
revoke all on sequence public.kj_invoice_no_seq from public, anon, authenticated;

-- Allocates (burns) the next number. For direct-insert legacy paths
-- only; save_bill() allocates internally — never call both per bill.
create or replace function public.next_invoice_no() returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  return 'KJ-' || nextval('public.kj_invoice_no_seq')::text;
end $$;

-- Display-only peek at the number the next saved bill will get.
-- Two devices can preview the same number; save_bill() is the truth.
create or replace function public.invoice_no_preview() returns text
language plpgsql security definer set search_path = public as $$
declare v_last bigint; v_called boolean;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  select last_value, is_called into v_last, v_called
    from public.kj_invoice_no_seq;
  return 'KJ-' || (case when v_called then v_last + 1 else v_last end)::text;
end $$;

revoke execute on function public.next_invoice_no() from public, anon;
revoke execute on function public.invoice_no_preview() from public, anon;
grant execute on function public.next_invoice_no() to authenticated;
grant execute on function public.invoice_no_preview() to authenticated;

-- =====================================================================
-- 4. CHECK constraints mirroring billErrors(). Added NOT VALID then
--    VALIDATEd, and ONLY where no existing row violates them — dirty
--    historical rows produce a NOTICE and a skip, never a failed run.
--    invoice_items.amount may be negative (Discount / Old gold
--    exchange lines), so there is deliberately no amount >= 0 check.
-- =====================================================================
do $$
declare r record; v_bad bigint; v_ok boolean;
begin
  for r in
    select * from (values
      ('invoices',          'kj_inv_taxable_nonneg',   'taxable_amount >= 0'),
      ('invoices',          'kj_inv_cgst_nonneg',      'cgst_amount >= 0'),
      ('invoices',          'kj_inv_sgst_nonneg',      'sgst_amount >= 0'),
      ('invoices',          'kj_inv_total_nonneg',     'grand_total >= 0'),
      ('invoices',          'kj_inv_paid_nonneg',      'amount_paid >= 0'),
      ('invoices',          'kj_inv_paid_le_total',    'amount_paid <= grand_total + 0.01'),
      ('invoices',          'kj_inv_roundoff_range',   'round_off between -1 and 1'),
      ('invoice_items',     'kj_item_making_nonneg',   'making_charge >= 0'),
      ('invoice_items',     'kj_item_making_pct',      'making_percent between 0 and 100'),
      ('invoice_items',     'kj_item_wastage_pct',     'wastage_percent between 0 and 50'),
      ('invoice_items',     'kj_item_wastage_nonneg',  'wastage_charge >= 0'),
      ('invoice_items',     'kj_item_hallmark_nonneg', 'hallmark_charge >= 0'),
      ('invoice_items',     'kj_item_gst_range',       'gst_percent between 0 and 28'),
      ('invoice_items',     'kj_item_weight_nonneg',   'weight_grams is null or weight_grams >= 0'),
      ('stock_items',       'kj_stock_qty_nonneg',     'qty >= 0'),
      ('stock_items',       'kj_stock_rate_nonneg',    'rate >= 0'),
      ('stock_items',       'kj_stock_gst_range',      'gst_percent between 0 and 28'),
      ('stock_items',       'kj_stock_weight_nonneg',  'weight_grams is null or weight_grams >= 0'),
      ('stock_items',       'kj_stock_making_pct',     'making_percent between 0 and 100'),
      ('stock_items',       'kj_stock_wastage_pct',    'wastage_percent between 0 and 50'),
      ('old_gold_vouchers', 'kj_voucher_amount_pos',   'amount > 0'),
      ('old_gold_vouchers', 'kj_voucher_balance',      'balance >= 0 and balance <= amount + 0.01'),
      ('estimates',         'kj_estimate_total_nonneg','total >= 0'),
      ('girvi',             'kj_girvi_loan_nonneg',    'loan_amount >= 0'),
      ('girvi',             'kj_girvi_weight_nonneg',  'weight_grams is null or weight_grams >= 0'),
      ('gold_schemes',      'kj_scheme_amounts',       'monthly_amount >= 0 and months_total > 0 and months_paid >= 0'),
      ('orders_repairs',    'kj_order_amounts',        'advance_amount >= 0 and (estimated_amount is null or estimated_amount >= 0)'),
      ('shop_settings',     'kj_settings_rates_nonneg','(rate_24k is null or rate_24k >= 0) and (rate_22k is null or rate_22k >= 0) and (rate_18k is null or rate_18k >= 0) and (rate_silver is null or rate_silver >= 0)')
    ) as t(tbl, cname, expr)
  loop
    if to_regclass('public.' || r.tbl) is null then
      raise notice 'SKIPPED constraint %: table % does not exist', r.cname, r.tbl;
      continue;
    end if;
    if exists (select 1 from pg_constraint
                where conname = r.cname
                  and conrelid = ('public.' || r.tbl)::regclass) then
      continue; -- already added by an earlier run
    end if;
    v_ok := true;
    begin
      execute format('select count(*) from public.%I where not coalesce((%s), true)',
                     r.tbl, r.expr) into v_bad;
    exception when others then
      raise notice 'SKIPPED constraint % on %: %', r.cname, r.tbl, sqlerrm;
      v_ok := false;
    end;
    if not v_ok then continue; end if;
    if v_bad > 0 then
      raise notice 'SKIPPED constraint % on %: % existing row(s) violate (%). Clean them, then re-run this file.',
        r.cname, r.tbl, v_bad, r.expr;
      continue;
    end if;
    execute format('alter table public.%I add constraint %I check (%s) not valid',
                   r.tbl, r.cname, r.expr);
    execute format('alter table public.%I validate constraint %I', r.tbl, r.cname);
  end loop;
end $$;

-- =====================================================================
-- 5. save_bill(payload jsonb) — the transactional bill save.
--    Payload = existing offline-queue shape { invoice, newCustomer }.
--    Everything below commits or rolls back together: a mid-save
--    failure can no longer leave a partial bill, resurrect stock, or
--    half-redeem a voucher. Replay with the same offlineId returns
--    the already-saved bill (already_saved=true).
-- =====================================================================
create or replace function public.save_bill(payload jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  inv        jsonb := coalesce(payload -> 'invoice', payload);
  new_cust   jsonb := payload -> 'newCustomer';
  items      jsonb := coalesce(inv -> 'items', '[]'::jsonb);
  breakdown  jsonb := coalesce(inv -> 'paymentBreakdown', '{}'::jsonb);
  v_offline  text  := nullif(btrim(coalesce(inv ->> 'offlineId',
                                            inv ->> 'client_offline_id', '')), '');
  v_existing public.invoices%rowtype;
  v_taxable  numeric; v_cgst numeric; v_sgst numeric; v_round numeric;
  v_total    numeric; v_paid numeric;
  v_voucher_amt numeric; v_voucher_credit numeric;
  v_exchange numeric; v_parts_sum numeric := 0; v_part numeric;
  v_mode     text; v_due date;
  v_cust_id  uuid; v_cust_token text; v_phone text;
  v_created_cust boolean := false;
  v_inv_id   uuid; v_inv_no text; v_attempt int := 0;
  v_constraint text; v_agg_count int; v_upd_count int;
  v_voucher_id uuid; v_voucher_balance numeric; v_credit_no text;
  e jsonb; k text;
  uuid_re constant text :=
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  if v_offline is null then
    raise exception 'offlineId is required (idempotency key)';
  end if;

  -- Idempotent replay: this bill already saved (double-click, offline
  -- re-sync, retry after a lost response). Return it, change nothing.
  select * into v_existing from public.invoices
   where client_offline_id = v_offline;
  if found then
    select public_token into v_cust_token from public.customers
     where id = v_existing.customer_id;
    return jsonb_build_object(
      'invoice_id', v_existing.id, 'invoice_no', v_existing.invoice_no,
      'customer_id', v_existing.customer_id,
      'customer_token', v_cust_token,
      'already_saved', true,
      'renumbered', (inv ->> 'no') is distinct from v_existing.invoice_no,
      'provisional_no', inv ->> 'no');
  end if;

  -- ---- Parse + validate header numbers (mirror billErrors) ----
  begin
    v_taxable := coalesce((inv ->> 'taxable')::numeric, 0);
    v_cgst    := coalesce((inv ->> 'cgst')::numeric, 0);
    v_sgst    := coalesce((inv ->> 'sgst')::numeric, 0);
    v_round   := coalesce((inv ->> 'round')::numeric, 0);
    v_total   := coalesce((inv ->> 'total')::numeric, -1);
    v_paid    := coalesce((inv ->> 'paid')::numeric, 0);
    v_voucher_amt    := coalesce((inv ->> 'voucherAmt')::numeric, 0);
    v_voucher_credit := coalesce((inv ->> 'voucherCredit')::numeric, 0);
    v_exchange := coalesce((inv ->> 'exchangeWeight')::numeric, 0)
                * coalesce((inv ->> 'exchangeRate')::numeric, 0);
    if coalesce((inv ->> 'exchangeWeight')::numeric, 0) < 0
       or coalesce((inv ->> 'exchangeRate')::numeric, 0) < 0 then
      raise exception 'old gold exchange weight/rate cannot be negative';
    end if;
  exception when invalid_text_representation then
    raise exception 'bill contains a non-numeric amount';
  end;
  v_taxable := round(v_taxable, 2); v_cgst := round(v_cgst, 2);
  v_sgst := round(v_sgst, 2);       v_round := round(v_round, 2);
  v_total := round(v_total, 2);     v_paid := round(v_paid, 2);
  v_voucher_amt := round(v_voucher_amt, 2);
  v_voucher_credit := round(v_voucher_credit, 2);
  v_exchange := round(v_exchange, 2);

  if nullif(btrim(coalesce(inv ->> 'customerName', '')), '') is null then
    raise exception 'customer name is required';
  end if;
  if v_taxable < 0 or v_cgst < 0 or v_sgst < 0 then
    raise exception 'taxable/GST amounts cannot be negative';
  end if;
  if v_total < 0 then
    raise exception 'bill total cannot be negative';
  end if;
  if v_round < -1 or v_round > 1 then
    raise exception 'round-off out of range';
  end if;
  if v_voucher_amt < 0 or v_voucher_credit < 0 then
    raise exception 'voucher amounts cannot be negative';
  end if;
  if v_voucher_amt > 0 and v_voucher_credit > 0 then
    raise exception 'a bill cannot both redeem and issue a voucher';
  end if;
  -- Gross-consistency check (paise tolerance): catches tampered or
  -- badly computed totals without re-implementing the whole calc.
  if abs(v_total - greatest(0, v_taxable + v_cgst + v_sgst
                               - v_exchange - v_voucher_amt)) > 1.01 then
    raise exception 'bill total does not match taxable + GST - exchange - voucher';
  end if;

  -- Split payments: every part >= 0 (QA: negative cash part over-
  -- credited the khata). When parts are present they ARE the paid
  -- amount, so amount_paid always equals the payment rows.
  foreach k in array array['cash', 'upi', 'card'] loop
    begin
      v_part := coalesce((breakdown ->> k)::numeric, 0);
    exception when invalid_text_representation then
      raise exception 'payment amount is not numeric';
    end;
    if v_part < 0 then
      raise exception 'split payment (%) cannot be negative', k;
    end if;
    v_parts_sum := v_parts_sum + round(v_part, 2);
  end loop;
  if v_parts_sum > 0 then
    if abs(v_parts_sum - v_paid) > 1.01 then
      raise exception 'split payments do not add up to the paid amount';
    end if;
    v_paid := v_parts_sum;
  end if;
  if v_paid < 0 or v_paid > v_total + 0.01 then
    raise exception 'paid amount cannot exceed the bill total';
  end if;
  if v_paid > v_total then v_paid := v_total; end if;

  v_mode := lower(coalesce(inv ->> 'paymentMode', ''));
  if v_mode not in ('cash', 'upi', 'card', 'credit', 'mixed') then
    v_mode := case when v_paid <= 0 then 'credit' else 'mixed' end;
  end if;
  if coalesce(inv ->> 'dueDate', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    v_due := (inv ->> 'dueDate')::date;
  end if;

  -- ---- Validate items ----
  if jsonb_typeof(items) <> 'array'
     or jsonb_array_length(items) < 1 or jsonb_array_length(items) > 100 then
    raise exception 'bill must have between 1 and 100 items';
  end if;
  for e in select * from jsonb_array_elements(items) loop
    if nullif(btrim(coalesce(e ->> 'description', '')), '') is null then
      raise exception 'every item needs a description';
    end if;
    begin
      if coalesce((e ->> 'qty')::numeric, 0) <= 0
         or coalesce((e ->> 'qty')::numeric, 0) > 10000 then
        raise exception 'item quantity out of range';
      end if;
      if abs(coalesce((e ->> 'rate')::numeric, 0)) <= 0 then
        raise exception 'item rate must be above zero';
      end if;
      if coalesce((e ->> 'making')::numeric, 0) < 0
         or coalesce((e ->> 'wastage')::numeric, 0) < 0
         or coalesce((e ->> 'hallmark')::numeric, 0) < 0 then
        raise exception 'making/wastage/hallmark cannot be negative';
      end if;
      if coalesce((e ->> 'makingPct')::numeric, 0) not between 0 and 100
         or coalesce((e ->> 'wastagePct')::numeric, 0) not between 0 and 50 then
        raise exception 'making/wastage percent out of range';
      end if;
      if coalesce((e ->> 'gst')::numeric, 0) not between 0 and 28 then
        raise exception 'GST percent out of range';
      end if;
      if coalesce((e ->> 'weight')::numeric, 0) < 0 then
        raise exception 'item weight cannot be negative';
      end if;
      if coalesce((e ->> 'amount')::numeric, 0) < 0
         and coalesce(e ->> 'category', '') not in ('discount', 'exchange') then
        raise exception 'only discount/exchange lines may be negative';
      end if;
    exception when invalid_text_representation then
      raise exception 'item contains a non-numeric value';
    end;
    if coalesce(e ->> 'stockId', '') <> ''
       and (e ->> 'stockId') !~ uuid_re then
      raise exception 'invalid stock item reference';
    end if;
  end loop;

  if v_voucher_amt > 0 then
    if coalesce(inv ->> 'voucherId', '') !~ uuid_re then
      raise exception 'voucher reference is missing or invalid';
    end if;
    v_voucher_id := (inv ->> 'voucherId')::uuid;
  end if;

  -- Owner-guard bypass for THIS transaction only (stock decrement and
  -- voucher balance below are protected columns; staff billing must
  -- still work). PostgREST callers cannot set this GUC themselves.
  perform set_config('kj.bypass_guard', '1', true);

  -- ---- Resolve customer (dedupe by mobile, then by token) ----
  v_phone := nullif(regexp_replace(coalesce(
               new_cust ->> 'phone', inv ->> 'phone', ''), '\D', '', 'g'), '');
  if length(coalesce(v_phone, '')) > 10 then
    v_phone := right(v_phone, 10);
  end if;
  if coalesce(inv ->> 'customerId', '') ~ uuid_re and new_cust is null then
    select id, public_token into v_cust_id, v_cust_token
      from public.customers
     where id = (inv ->> 'customerId')::uuid and deleted_at is null;
    if v_cust_id is null then
      raise exception 'selected customer no longer exists';
    end if;
  else
    if v_phone is not null and length(v_phone) = 10 then
      select id, public_token into v_cust_id, v_cust_token
        from public.customers
       where phone = v_phone and deleted_at is null
       order by created_at limit 1;
    end if;
    if v_cust_id is null and coalesce(new_cust ->> 'token', '') <> '' then
      select id, public_token into v_cust_id, v_cust_token
        from public.customers where public_token = new_cust ->> 'token';
    end if;
    if v_cust_id is null then
      insert into public.customers (name, phone, address, public_token)
      values (coalesce(nullif(btrim(new_cust ->> 'name'), ''),
                       btrim(inv ->> 'customerName')),
              v_phone,
              nullif(btrim(coalesce(new_cust ->> 'address',
                                    inv ->> 'address', '')), ''),
              case when length(coalesce(new_cust ->> 'token', '')) >= 32
                   then new_cust ->> 'token'
                   else encode(gen_random_bytes(24), 'hex') end)
      returning id, public_token into v_cust_id, v_cust_token;
      v_created_cust := true;
    end if;
  end if;

  -- ---- Invoice with server-allocated number ----
  loop
    v_attempt := v_attempt + 1;
    v_inv_no := 'KJ-' || nextval('public.kj_invoice_no_seq')::text;
    v_constraint := null;
    begin
      insert into public.invoices (
        invoice_no, customer_id, customer_name, customer_phone,
        customer_address, due_date, taxable_amount, cgst_amount,
        sgst_amount, round_off, grand_total, amount_paid, payment_mode,
        status, client_offline_id, created_by)
      values (
        v_inv_no, v_cust_id, btrim(inv ->> 'customerName'), v_phone,
        nullif(btrim(coalesce(inv ->> 'address', '')), ''), v_due,
        v_taxable, v_cgst, v_sgst, v_round, v_total, v_paid, v_mode,
        'issued', v_offline, auth.uid())
      returning id into v_inv_id;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
    end;
    exit when v_constraint is null;
    -- Concurrent replay of the same offline bill won the race.
    select * into v_existing from public.invoices
     where client_offline_id = v_offline;
    if found then
      -- Remove the duplicate customer this losing race just created.
      if v_created_cust and v_cust_id is distinct from v_existing.customer_id then
        delete from public.customers c where c.id = v_cust_id
          and not exists (select 1 from public.invoices i where i.customer_id = c.id)
          and not exists (select 1 from public.payments p where p.customer_id = c.id);
      end if;
      select public_token into v_cust_token from public.customers
       where id = v_existing.customer_id;
      return jsonb_build_object(
        'invoice_id', v_existing.id, 'invoice_no', v_existing.invoice_no,
        'customer_id', v_existing.customer_id,
        'customer_token', v_cust_token, 'already_saved', true,
        'renumbered',
          (inv ->> 'no') is distinct from v_existing.invoice_no,
        'provisional_no', inv ->> 'no');
    end if;
    -- A legacy client inserted this KJ- number directly; take the
    -- next sequence value instead of losing the bill.
    if v_constraint not like '%invoice_no%' or v_attempt >= 5 then
      raise exception 'could not allocate an invoice number (%)', v_constraint;
    end if;
  end loop;

  -- ---- Items ----
  insert into public.invoice_items (
    invoice_id, stock_item_id, description, hsn, qty, rate,
    weight_grams, purity, making_charge, making_percent,
    wastage_percent, wastage_charge, hallmark_charge, gst_percent,
    amount, huid)
  select v_inv_id,
         case when coalesce(x ->> 'stockId', '') ~ uuid_re
              then (x ->> 'stockId')::uuid end,
         btrim(x ->> 'description'),
         coalesce(nullif(btrim(coalesce(x ->> 'hsn', '')), ''), '7113'),
         (x ->> 'qty')::numeric,
         abs((x ->> 'rate')::numeric),
         case when coalesce((x ->> 'weight')::numeric, 0) > 0
              then (x ->> 'weight')::numeric end,
         nullif(btrim(coalesce(x ->> 'purity', '')), ''),
         coalesce((x ->> 'making')::numeric, 0),
         coalesce((x ->> 'makingPct')::numeric, 0),
         coalesce((x ->> 'wastagePct')::numeric, 0),
         coalesce((x ->> 'wastage')::numeric, 0),
         coalesce((x ->> 'hallmark')::numeric, 0),
         coalesce((x ->> 'gst')::numeric, 0),
         coalesce((x ->> 'amount')::numeric, 0),
         nullif(upper(btrim(coalesce(x ->> 'huid', ''))), '')
    from jsonb_array_elements(items) x;

  -- ---- Conditional stock decrement, aggregated per stock item ----
  -- (QA: duplicate rows for one piece oversold; absolute-qty writes
  -- resurrected stock. Here qty only ever moves by the billed amount
  -- and the whole bill rolls back if any piece is short.)
  with agg as (
    select (x ->> 'stockId')::uuid as sid,
           sum((x ->> 'qty')::numeric) as q
      from jsonb_array_elements(items) x
     where coalesce(x ->> 'stockId', '') ~ uuid_re
       and coalesce(x ->> 'category', '') not in ('discount', 'exchange')
     group by 1
  ), upd as (
    update public.stock_items s
       set qty = s.qty - agg.q
      from agg
     where s.id = agg.sid and s.deleted_at is null and s.qty >= agg.q
    returning s.id
  )
  select (select count(*) from agg), (select count(*) from upd)
    into v_agg_count, v_upd_count;
  if v_upd_count <> v_agg_count then
    raise exception 'insufficient stock for one or more items — bill not saved';
  end if;

  -- ---- Payments ----
  if v_parts_sum > 0 then
    insert into public.payments
      (customer_id, invoice_id, amount, mode, note, created_by)
    select v_cust_id, v_inv_id, round((breakdown ->> m)::numeric, 2), m,
           'Paid at billing (' || m || ')', auth.uid()
      from unnest(array['cash', 'upi', 'card']) m
     where coalesce((breakdown ->> m)::numeric, 0) > 0;
  elsif v_paid > 0 then
    insert into public.payments
      (customer_id, invoice_id, amount, mode, note, created_by)
    values (v_cust_id, v_inv_id, v_paid, v_mode, 'Paid at billing',
            auth.uid());
  end if;

  -- ---- Voucher redemption: guarded partial-balance decrement ----
  if v_voucher_amt > 0 then
    update public.old_gold_vouchers
       set balance = round(balance - v_voucher_amt, 2),
           status = case when balance - v_voucher_amt <= 0.005
                         then 'redeemed' else 'active' end,
           redeemed_invoice_id = v_inv_id
     where id = v_voucher_id and status = 'active'
       and deleted_at is null and balance >= v_voucher_amt - 0.005
       and (customer_id is null or customer_id = v_cust_id)
    returning balance into v_voucher_balance;
    if not found then
      raise exception 'voucher is not available for this customer or balance is insufficient — bill not saved';
    end if;
  end if;

  -- ---- Excess old-gold credit: issue voucher ----
  if v_voucher_credit > 0 then
    v_credit_no := 'OGV-' || v_inv_no;
    insert into public.old_gold_vouchers (
      voucher_no, customer_id, customer_name, weight_grams, rate,
      amount, balance, status)
    values (v_credit_no, v_cust_id, btrim(inv ->> 'customerName'),
            nullif(coalesce((inv ->> 'exchangeWeight')::numeric, 0), 0),
            nullif(coalesce((inv ->> 'exchangeRate')::numeric, 0), 0),
            v_voucher_credit, v_voucher_credit, 'active')
    on conflict (voucher_no) do nothing;
  end if;

  return jsonb_build_object(
    'invoice_id', v_inv_id, 'invoice_no', v_inv_no,
    'customer_id', v_cust_id, 'customer_token', v_cust_token,
    'already_saved', false,
    'renumbered', (inv ->> 'no') is distinct from v_inv_no,
    'provisional_no', inv ->> 'no',
    'voucher_credit_no', v_credit_no,
    'voucher_balance_after', v_voucher_balance);
end $$;

revoke execute on function public.save_bill(jsonb) from public, anon;
grant execute on function public.save_bill(jsonb) to authenticated;

-- =====================================================================
-- 6. Customer-account totals aggregate (Edge Function; replaces the
--    1000-row client-side sum that silently truncated). Service-role
--    only — never callable by anon/authenticated browsers.
-- =====================================================================
create or replace function public.customer_account_totals(p_customer_id uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'total_purchases', coalesce((select sum(grand_total) from public.invoices
                                  where customer_id = p_customer_id
                                    and status = 'issued'
                                    and deleted_at is null), 0),
    'total_paid',      coalesce((select sum(amount) from public.payments
                                  where customer_id = p_customer_id
                                    and deleted_at is null), 0),
    'invoice_count',   (select count(*) from public.invoices
                         where customer_id = p_customer_id
                           and status = 'issued' and deleted_at is null),
    'payment_count',   (select count(*) from public.payments
                         where customer_id = p_customer_id
                           and deleted_at is null))
$$;
revoke execute on function public.customer_account_totals(uuid)
  from public, anon, authenticated;
grant execute on function public.customer_account_totals(uuid) to service_role;

-- =====================================================================
-- 7. Owner-only guard trigger. RLS policies cannot compare OLD vs NEW,
--    so protected-column enforcement lives here. Applies only to a
--    logged-in non-owner (staff): the owner, the SQL Editor and the
--    service role (auth.uid() is null) are unaffected, and save_bill
--    sets a transaction-local bypass for its stock/voucher updates.
--    Consequences (intended): staff can no longer soft-delete bills/
--    customers/payments, alter bill totals or paid amounts, rotate a
--    customer link token, edit voucher balances, merge duplicate
--    customers (moves customer_id + soft-deletes), or cancel a bill.
--    Staff billing, khata receipts, stock/customer edits, scheme
--    instalments and status updates keep working.
-- =====================================================================
create or replace function public.kj_guard_protected_update()
returns trigger
language plpgsql security definer set search_path = public as $$
declare protected text[]; col text; oldj jsonb; newj jsonb;
begin
  if auth.uid() is null or public.is_owner() then
    return new;
  end if;
  if coalesce(current_setting('kj.bypass_guard', true), '') = '1' then
    return new;
  end if;
  protected := case tg_table_name
    when 'invoices' then array['invoice_no','customer_id','taxable_amount',
      'cgst_amount','sgst_amount','round_off','grand_total','amount_paid',
      'status','client_offline_id','created_by','deleted_at']
    when 'invoice_items' then array['invoice_id','stock_item_id',
      'description','hsn','qty','rate','weight_grams','making_charge',
      'making_percent','wastage_percent','wastage_charge','hallmark_charge',
      'gst_percent','amount']
    when 'payments' then array['customer_id','invoice_id','amount',
      'created_by','deleted_at']
    when 'customers' then array['public_token','deleted_at']
    when 'stock_items' then array['deleted_at']
    when 'old_gold_vouchers' then array['customer_id','amount','balance',
      'status','redeemed_invoice_id','deleted_at']
    when 'cash_book' then array['entry_date','kind','amount','deleted_at']
    when 'girvi' then array['customer_id','loan_amount','deleted_at']
    when 'gold_schemes' then array['customer_id','monthly_amount',
      'months_total','deleted_at']
    when 'orders_repairs' then array['customer_id','advance_amount',
      'deleted_at']
    when 'estimates' then array['total','payload','deleted_at']
    when 'karigar_jobs' then array['deleted_at']
    else array['deleted_at']
  end;
  oldj := to_jsonb(old); newj := to_jsonb(new);
  foreach col in array protected loop
    if (oldj -> col) is distinct from (newj -> col) then
      raise exception 'Only the shop owner can change % on %',
        col, tg_table_name using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

-- =====================================================================
-- 8. Audit trigger: actor from the JWT, changed column names only.
--    Never blocks the business write (audit failure is swallowed),
--    and never copies row contents (tokens/PII) into the log. The
--    app's manual audit() calls may now duplicate entries — harmless;
--    the client can drop them in a later cleanup.
-- =====================================================================
create or replace function public.kj_audit_trigger()
returns trigger
language plpgsql security definer set search_path = public as $$
declare oldj jsonb; newj jsonb; changed text[]; v_entity_id text;
begin
  begin
    if tg_op = 'DELETE' then
      v_entity_id := to_jsonb(old) ->> 'id';
    else
      v_entity_id := to_jsonb(new) ->> 'id';
    end if;
    if tg_op = 'UPDATE' then
      oldj := to_jsonb(old); newj := to_jsonb(new);
      select array_agg(key order by key) into changed
        from jsonb_object_keys(newj) as key
       where (oldj -> key) is distinct from (newj -> key)
         and key <> 'updated_at';
      if changed is null then
        return new; -- no-op update, nothing to audit
      end if;
    end if;
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (auth.uid(), lower(tg_op), tg_table_name,
            coalesce(v_entity_id, ''),
            jsonb_build_object('op', tg_op, 'changed', changed));
  exception when others then
    null; -- audit must never break billing
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['customers','stock_items','invoices',
      'invoice_items','payments','girvi','gold_schemes','karigar_jobs',
      'orders_repairs','estimates','old_gold_vouchers','cash_book']
  loop
    if to_regclass('public.' || t) is null then
      raise notice 'guard/audit triggers skipped for missing table %', t;
      continue;
    end if;
    execute format('drop trigger if exists kj_guard_%s on public.%I', t, t);
    execute format('create trigger kj_guard_%s before update on public.%I
                      for each row execute function public.kj_guard_protected_update()', t, t);
    execute format('drop trigger if exists kj_audit_%s on public.%I', t, t);
    execute format('create trigger kj_audit_%s after insert or update or delete
                      on public.%I for each row
                      execute function public.kj_audit_trigger()', t, t);
  end loop;
  -- Settings + profiles: audit only (update already owner-only by RLS).
  foreach t in array array['shop_settings','profiles'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists kj_audit_%s on public.%I', t, t);
    execute format('create trigger kj_audit_%s after insert or update or delete
                      on public.%I for each row
                      execute function public.kj_audit_trigger()', t, t);
  end loop;
end $$;

-- =====================================================================
-- 9. Grants / RLS tightening
-- =====================================================================
-- Anon: public_rates only. Authenticated: no hard delete anywhere.
revoke all on all tables in schema public from anon;
grant select on public.public_rates to anon, authenticated;
revoke delete, truncate, references, trigger
  on all tables in schema public from authenticated;

-- Profiles: own row for staff; owner can see/create/update all
-- (staff onboarding + role changes become owner-only at the DB).
grant select, insert, update on public.profiles to authenticated;
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for select to authenticated using (id = auth.uid());
drop policy if exists "owner read profiles" on public.profiles;
create policy "owner read profiles" on public.profiles
  for select to authenticated using (public.is_owner());
drop policy if exists "owner insert profiles" on public.profiles;
create policy "owner insert profiles" on public.profiles
  for insert to authenticated with check (public.is_owner());
drop policy if exists "owner update profiles" on public.profiles;
create policy "owner update profiles" on public.profiles
  for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- Shop settings: re-assert staff-read / owner-write (drift-proofing).
drop policy if exists "staff read settings" on public.shop_settings;
create policy "staff read settings" on public.shop_settings
  for select to authenticated using (public.is_staff());
drop policy if exists "owner update settings" on public.shop_settings;
create policy "owner update settings" on public.shop_settings
  for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- Audit log: append-only, actor must be the caller. (Trigger-written
-- rows bypass RLS as the function owner; manual rows stay honest.)
revoke update, delete on public.audit_log from authenticated;
drop policy if exists "staff read audit" on public.audit_log;
create policy "staff read audit" on public.audit_log
  for select to authenticated using (public.is_staff());
drop policy if exists "staff insert audit" on public.audit_log;
create policy "staff insert audit" on public.audit_log
  for insert to authenticated
  with check (public.is_staff() and actor = auth.uid());

-- Service role least privilege: the customer-account Edge Function
-- only READS these tables. 02 granted insert/update/delete on every
-- current and future table; take that back. If another server-side
-- writer is ever added, grant it only the tables/verbs it needs.
revoke insert, update, delete on all tables in schema public
  from service_role;
grant select on public.customers, public.invoices, public.invoice_items,
  public.payments, public.gold_schemes, public.stock_items,
  public.old_gold_vouchers
  to service_role;
alter default privileges in schema public
  revoke insert, update, delete on tables from service_role;
alter default privileges in schema public
  grant select on tables to service_role;

-- =====================================================================
-- 10. OPTIONAL follow-ups — DO NOT run yet (commented on purpose)
-- =====================================================================
-- a) After the client bills ONLY via save_bill() (and the offline
--    queue is drained), close the direct-insert bypass so staff
--    cannot hand-craft invoices/items over REST. Payments insert
--    stays (khata receipts). Test staff billing right after running.
-- revoke insert on public.invoices, public.invoice_items from authenticated;
--
-- b) Storage: after the app serves collection photos via signed URLs
--    (or a public_visible-checked policy), replace the anon-read-all
--    policy from 02. Sketch (verify photo_url/photo_thumb_url format
--    against real rows first — name matching is format-sensitive):
-- drop policy if exists "public read product photos" on storage.objects;
-- create policy "public read visible product photos" on storage.objects
--   for select to anon, authenticated
--   using (bucket_id = 'product-photos' and exists (
--     select 1 from public.stock_items s
--      where s.public_visible and s.deleted_at is null
--        and (s.photo_url like '%/' || name
--             or s.photo_thumb_url like '%/' || name)));
-- Then also set the bucket itself to private in Dashboard -> Storage.
--
-- c) Customer-link expiry/revoke (QA P2): needs a token_expires_at
--    column + Edge Function check + owner "reset link" UI together;
--    not done here to avoid half-breaking live customer links.
--    Token ROTATION is already owner-only via the guard trigger.
--
-- Verify after running (optional):
-- select public.invoice_no_preview();              -- as owner/staff
-- select tablename, policyname, cmd from pg_policies
--  where schemaname = 'public' order by tablename, cmd;
-- select conname, convalidated from pg_constraint
--  where conname like 'kj\_%' order by conname;
