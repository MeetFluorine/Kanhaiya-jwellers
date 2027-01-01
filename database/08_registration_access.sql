-- =====================================================================
-- Kanhaiya Jewellers — 08: Registration approval + Access Control
-- Run AFTER 06_qa_fix_pack.sql (and 07). Safe to re-run.
--
-- FINAL FLOW (chandan, 1 Jan 2027 — no OTP, no setup code):
--  * Owner handover: owner gets shop number + a dummy temporary
--    password. First login forces "Change Your Password" + passcode
--    setup (profiles.must_change_password = true). Then account is his.
--  * Anyone may submit a registration request from the site. It lands
--    as PENDING in the owner's Access Control. Owner approves (role
--    owner/staff) -> profile created -> login works. Owner rejects or
--    does nothing -> no profile -> RLS shows NO shop data at all.
--  * Public signup stays OFF in Supabase Auth: the kj-access Edge
--    Function (service role) creates the auth user + pending request.
--    An auth user without a profiles row can see nothing (02 + 06 RLS
--    require is_staff()/is_owner() on every shop table).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. profiles: contact + first-login password change flag
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists mobile text;
alter table public.profiles add column if not exists last_login_at timestamptz;
alter table public.profiles add column if not exists last_device text;
alter table public.profiles add column if not exists must_change_password boolean not null default false;

update public.profiles p set email = lower(u.email)
from auth.users u where u.id = p.id and (p.email is null or p.email = '');

create unique index if not exists profiles_email_uidx
  on public.profiles (lower(email)) where email is not null;
create unique index if not exists profiles_mobile_uidx
  on public.profiles (mobile) where mobile is not null;

-- ---------------------------------------------------------------------
-- 2. access_requests — pending approvals for the owner
-- ---------------------------------------------------------------------
create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  mobile text not null,
  email text not null,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  approved_role text check (approved_role in ('owner','staff')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id)
);
create index if not exists access_requests_status_idx
  on public.access_requests (status, created_at desc);
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;
grant select on public.access_requests to authenticated;
drop policy if exists "owner read access requests" on public.access_requests;
create policy "owner read access requests" on public.access_requests
  for select to authenticated using (public.is_owner());
-- Edge Function (service role) creates/refreshes requests.
grant select, insert, update on public.access_requests to service_role;
grant select on public.profiles to service_role;

-- ---------------------------------------------------------------------
-- 3. login_activity + user_devices (Access Control screens)
-- ---------------------------------------------------------------------
create table if not exists public.login_activity (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  event text not null check (event in ('success','failed','new_device','force_logout','registered','password_reset','approved','rejected')),
  device text,
  created_at timestamptz not null default now()
);
create index if not exists login_activity_created_idx
  on public.login_activity (created_at desc);
create index if not exists login_activity_email_idx
  on public.login_activity (lower(email), created_at desc);
alter table public.login_activity enable row level security;
revoke all on public.login_activity from anon, authenticated;
grant select on public.login_activity to authenticated;
drop policy if exists "owner read login activity" on public.login_activity;
create policy "owner read login activity" on public.login_activity
  for select to authenticated using (public.is_owner());
grant select, insert on public.login_activity to service_role;
grant usage, select on sequence public.login_activity_id_seq to service_role;

create table if not exists public.user_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_hash text not null,
  device_label text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, device_hash)
);
alter table public.user_devices enable row level security;
revoke all on public.user_devices from anon, authenticated;
grant select on public.user_devices to authenticated;
drop policy if exists "owner read devices" on public.user_devices;
create policy "owner read devices" on public.user_devices
  for select to authenticated using (public.is_owner() or user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 4. My access status (pending/rejected message on login screen)
-- ---------------------------------------------------------------------
create or replace function public.my_access_status()
returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.profiles where id = auth.uid())
      then jsonb_build_object('status','approved')
    when exists (select 1 from public.access_requests
                 where user_id = auth.uid() and status = 'pending')
      then jsonb_build_object('status','pending')
    when exists (select 1 from public.access_requests
                 where user_id = auth.uid() and status = 'rejected')
      then jsonb_build_object('status','rejected')
    else jsonb_build_object('status','none')
  end
$$;
revoke all on function public.my_access_status() from public, anon;
grant execute on function public.my_access_status() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Owner approve / reject — profile (role) created ONLY here
-- ---------------------------------------------------------------------
create or replace function public.approve_access_request(p_id uuid, p_role text)
returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare v_req public.access_requests%rowtype;
begin
  if not public.is_owner() then
    raise exception 'Only the owner can approve access.';
  end if;
  if p_role not in ('owner','staff') then
    raise exception 'Role must be owner or staff.';
  end if;
  update public.access_requests
     set status = 'approved', approved_role = p_role,
         decided_at = now(), decided_by = auth.uid()
   where id = p_id and status = 'pending'
  returning * into v_req;
  if not found then
    raise exception 'Request not found or already decided.';
  end if;
  insert into public.profiles (id, full_name, role, email, mobile)
  values (v_req.user_id, v_req.full_name, p_role, lower(v_req.email), v_req.mobile)
  on conflict (id) do update
    set full_name = excluded.full_name, role = excluded.role,
        email = excluded.email, mobile = excluded.mobile;
  insert into public.login_activity (user_id, email, event, device)
  values (v_req.user_id, lower(v_req.email), 'approved', 'by owner');
  return jsonb_build_object('ok', true, 'role', p_role, 'email', lower(v_req.email));
end $$;
revoke all on function public.approve_access_request(uuid,text) from public, anon;
grant execute on function public.approve_access_request(uuid,text) to authenticated;

create or replace function public.reject_access_request(p_id uuid)
returns boolean
language plpgsql security definer set search_path = public, auth as $$
declare v_req public.access_requests%rowtype;
begin
  if not public.is_owner() then
    raise exception 'Only the owner can reject access.';
  end if;
  update public.access_requests
     set status = 'rejected', decided_at = now(), decided_by = auth.uid()
   where id = p_id and status = 'pending'
  returning * into v_req;
  if not found then return false; end if;
  -- No profile is created, so RLS keeps every shop table closed.
  -- Kill any live session the pending user may hold.
  delete from auth.sessions where user_id = v_req.user_id;
  delete from auth.refresh_tokens where user_id = v_req.user_id::text;
  insert into public.login_activity (user_id, email, event, device)
  values (v_req.user_id, lower(v_req.email), 'rejected', 'by owner');
  return true;
end $$;
revoke all on function public.reject_access_request(uuid) from public, anon;
grant execute on function public.reject_access_request(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. First-login password change (dummy temp password handover)
-- ---------------------------------------------------------------------
create or replace function public.clear_must_change_password()
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_staff() then return false; end if;
  update public.profiles set must_change_password = false where id = auth.uid();
  return true;
end $$;
revoke all on function public.clear_must_change_password() from public, anon;
grant execute on function public.clear_must_change_password() to authenticated;

-- ---------------------------------------------------------------------
-- 7. Login resolution + activity logging
-- ---------------------------------------------------------------------
create or replace function public.resolve_login_email(p_id text)
returns text
language sql stable security definer set search_path = public as $$
  select email from public.profiles
  where email is not null and (
    lower(email) = lower(trim(coalesce(p_id,'')))
    or mobile = right(regexp_replace(coalesce(p_id,''), '\D', '', 'g'), 10)
  )
  limit 1
$$;
revoke all on function public.resolve_login_email(text) from public;
grant execute on function public.resolve_login_email(text) to anon, authenticated;

create or replace function public.log_failed_login(p_email text, p_device text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p_email,'')));
begin
  if v_email = '' or length(v_email) > 120 then return; end if;
  if (select count(*) from public.login_activity
      where lower(email) = v_email and event = 'failed'
        and created_at > now() - interval '1 hour') >= 30 then
    return;
  end if;
  insert into public.login_activity (email, event, device)
  values (v_email, 'failed', left(coalesce(p_device,''), 160));
end $$;
revoke all on function public.log_failed_login(text,text) from public;
grant execute on function public.log_failed_login(text,text) to anon, authenticated;

create or replace function public.record_login(p_device_hash text, p_device_label text)
returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_is_new boolean := false;
  v_known int;
begin
  if v_uid is null or not public.is_staff() then
    return jsonb_build_object('ok', false);
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;
  select count(*) into v_known from public.user_devices where user_id = v_uid;
  insert into public.user_devices (user_id, device_hash, device_label)
  values (v_uid, left(coalesce(p_device_hash,''), 80), left(coalesce(p_device_label,''), 160))
  on conflict (user_id, device_hash)
  do update set last_seen_at = now(), device_label = excluded.device_label;
  v_is_new := v_known > 0 and not exists (
    select 1 from public.user_devices
    where user_id = v_uid and device_hash = left(coalesce(p_device_hash,''),80)
      and first_seen_at < now() - interval '1 minute');
  update public.profiles
     set last_login_at = now(), last_device = left(coalesce(p_device_label,''),160),
         email = coalesce(email, v_email)
   where id = v_uid;
  insert into public.login_activity (user_id, email, event, device)
  values (v_uid, v_email, case when v_is_new then 'new_device' else 'success' end,
          left(coalesce(p_device_label,''),160));
  return jsonb_build_object('ok', true, 'new_device', v_is_new);
end $$;
revoke all on function public.record_login(text,text) from public, anon;
grant execute on function public.record_login(text,text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Owner Access Control actions
-- ---------------------------------------------------------------------
create or replace function public.remove_user_access(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path = public, auth as $$
declare v_role text;
begin
  if not public.is_owner() then
    raise exception 'Only the owner can remove user access.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot remove your own access.';
  end if;
  select role into v_role from public.profiles where id = p_user_id;
  if v_role is null then return false; end if;
  if v_role = 'owner' and (select count(*) from public.profiles where role='owner') <= 1 then
    raise exception 'The last owner cannot be removed.';
  end if;
  delete from public.profiles where id = p_user_id;
  update public.access_requests set status = 'rejected',
    decided_at = now(), decided_by = auth.uid()
  where user_id = p_user_id and status = 'approved';
  delete from auth.sessions where user_id = p_user_id;
  delete from auth.refresh_tokens where user_id = p_user_id::text;
  insert into public.login_activity (user_id, event)
  values (auth.uid(), 'force_logout');
  return true;
end $$;
revoke all on function public.remove_user_access(uuid) from public, anon;
grant execute on function public.remove_user_access(uuid) to authenticated;

create or replace function public.force_logout_user(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner can force logout.';
  end if;
  delete from auth.sessions where user_id = p_user_id;
  delete from auth.refresh_tokens where user_id = p_user_id::text;
  insert into public.login_activity (user_id, event, device)
  values (p_user_id, 'force_logout', 'by owner');
  return true;
end $$;
revoke all on function public.force_logout_user(uuid) from public, anon;
grant execute on function public.force_logout_user(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 9. OWNER HANDOVER (developer, at handover time — chandan's go-ahead)
--    1. Delete old owner auth user (Supabase Auth > Users) + profile.
--    2. Create fresh owner auth user (email = owner email, dummy
--       temporary password, Auto Confirm ON).
--    3. Insert profile with must_change_password = true:
--
--    insert into public.profiles (id, full_name, role, email, mobile, must_change_password)
--    select id, 'Kanhaiya Kumar', 'owner', lower(email), 'OWNER-MOBILE-10-DIGIT', true
--    from auth.users where lower(email) = 'OWNER-EMAIL-HERE'
--    on conflict (id) do update set role='owner', must_change_password=true,
--      mobile=excluded.mobile, email=excluded.email;
--
--    4. Give owner: shop number + dummy password. First login forces
--       Change Your Password + passcode. After that account is his.
-- =====================================================================
