-- =====================================================================
-- LSA Habitation Dashboard : Supabase schema
-- Run this whole file once in  Supabase Dashboard > SQL Editor > New query.
-- It is safe to run again (idempotent).
--
-- Access model
--   admin   : upload workbooks, replace the live dataset, view upload history,
--             download cleaned Excel, plus everything a viewer can do.
--   viewer  : read-only access to the live dashboard dataset.
--   pending : signed in but not yet approved. Sees nothing.
--
-- New accounts always start as 'pending'. Only the SQL editor (or the
-- service role) can change a role, via public.grant_role(). No browser
-- code can promote a user.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Profiles (one row per auth user, holds the role)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  role       text not null default 'pending' check (role in ('admin', 'viewer', 'pending')),
  created_at timestamptz not null default now()
);

-- Role helpers. SECURITY DEFINER so they can read profiles without
-- tripping over the profiles RLS policy themselves.
create or replace function public.app_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select coalesce((select p.role from public.profiles p where p.id = auth.uid()), 'none');
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.app_role() = 'admin';
$$;

create or replace function public.has_access()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.app_role() in ('admin', 'viewer');
$$;

-- Create a profile automatically whenever someone is added to auth.users.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users that existed before this script was run.
insert into public.profiles (id, email)
select u.id, u.email from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. Upload history
-- ---------------------------------------------------------------------
create table if not exists public.uploads (
  id                uuid primary key default gen_random_uuid(),
  original_filename text not null,
  uploaded_by       uuid references auth.users(id) on delete set null default auth.uid(),
  uploaded_by_email text default (auth.jwt() ->> 'email'),
  uploaded_at       timestamptz not null default now(),
  latest_data_date  date,               -- latest survey submission date in the workbook
  records_processed integer,            -- habitations after merging duplicates
  rows_read         integer,            -- Master rows read
  warnings_count    integer,            -- items needing a fix at source
  fixes_count       integer,            -- automatic fixes applied
  size_bytes        integer,            -- size of the processed JSON
  workbook_path     text,               -- original file in the private 'workbooks' bucket
  status            text not null default 'processing'
                    check (status in ('processing', 'published', 'superseded', 'failed')),
  error_message     text,
  published_at      timestamptz
);
create index if not exists uploads_uploaded_at_idx on public.uploads (uploaded_at desc);
create unique index if not exists uploads_one_published_idx on public.uploads ((status)) where status = 'published';

-- ---------------------------------------------------------------------
-- 3. Processed dataset: ONE jsonb document per upload (no chunking)
-- ---------------------------------------------------------------------
create table if not exists public.datasets (
  upload_id  uuid primary key references public.uploads(id) on delete cascade,
  data       jsonb not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. app_state: single row pointing at the live dataset.
--    Viewers read this to learn what is current; realtime watches it.
-- ---------------------------------------------------------------------
create table if not exists public.app_state (
  id                boolean primary key default true check (id),
  current_upload_id uuid references public.uploads(id) on delete set null,
  original_filename text,
  uploaded_at       timestamptz,
  latest_data_date  date,
  records_processed integer,
  version           bigint not null default 0,
  updated_at        timestamptz not null default now()
);
insert into public.app_state (id) values (true) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.uploads   enable row level security;
alter table public.datasets  enable row level security;
alter table public.app_state enable row level security;

-- profiles: you can read your own row; admins can read all. Nobody can write from the browser.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- uploads: admins only. Insert is limited to new 'processing' rows owned by the caller.
drop policy if exists uploads_select on public.uploads;
create policy uploads_select on public.uploads
  for select to authenticated
  using (public.is_admin());

drop policy if exists uploads_insert on public.uploads;
create policy uploads_insert on public.uploads
  for insert to authenticated
  with check (public.is_admin() and status = 'processing' and uploaded_by = auth.uid());

-- datasets: approved users may read ONLY the live dataset; admins may also insert one
-- for an upload that is still 'processing'. The switch to live happens in publish_upload().
drop policy if exists datasets_select on public.datasets;
create policy datasets_select on public.datasets
  for select to authenticated
  using (
    public.is_admin()
    or (public.has_access()
        and upload_id = (select s.current_upload_id from public.app_state s where s.id))
  );

drop policy if exists datasets_insert on public.datasets;
create policy datasets_insert on public.datasets
  for insert to authenticated
  with check (
    public.is_admin()
    and exists (select 1 from public.uploads u
                where u.id = upload_id and u.status = 'processing' and u.uploaded_by = auth.uid())
  );

-- app_state: approved users read; nobody writes directly.
drop policy if exists app_state_select on public.app_state;
create policy app_state_select on public.app_state
  for select to authenticated
  using (public.has_access());

-- Least privilege on top of RLS.
revoke all on public.profiles, public.uploads, public.datasets, public.app_state from anon;
revoke all on public.profiles, public.uploads, public.datasets, public.app_state from authenticated;
grant select on public.profiles, public.app_state to authenticated;
grant select, insert on public.uploads, public.datasets to authenticated;

-- ---------------------------------------------------------------------
-- 6. Publishing: the only way a dataset becomes live.
--    Runs in one transaction, so the previous dataset stays live
--    unless every check passes.
-- ---------------------------------------------------------------------
create or replace function public.publish_upload(p_upload_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  u    public.uploads%rowtype;
  d    jsonb;
  keep constant int := 10;   -- how many past datasets to keep for rollback (history rows are kept forever)
begin
  if not public.is_admin() then
    raise exception 'Only administrators can publish an upload' using errcode = '42501';
  end if;

  -- serialise concurrent publishes
  perform 1 from public.app_state where id for update;

  -- clean up abandoned uploads (browser closed mid-way)
  delete from public.datasets
   where upload_id in (select id from public.uploads
                        where status = 'processing' and uploaded_at < now() - interval '1 hour');
  update public.uploads
     set status = 'failed', error_message = 'Upload did not finish (browser closed or connection lost).'
   where status = 'processing' and uploaded_at < now() - interval '1 hour';

  select * into u from public.uploads where id = p_upload_id for update;
  if not found then
    raise exception 'Upload % was not found', p_upload_id;
  end if;
  if u.status <> 'processing' then
    raise exception 'Upload % cannot be published because its status is %', p_upload_id, u.status;
  end if;

  select ds.data into d from public.datasets ds where ds.upload_id = p_upload_id;
  if d is null then
    raise exception 'The processed dataset for upload % was not saved', p_upload_id;
  end if;
  if jsonb_typeof(d -> 'records') is distinct from 'array' or jsonb_array_length(d -> 'records') = 0 then
    raise exception 'The dataset contains no habitation records';
  end if;
  if jsonb_typeof(d -> 'targets') is distinct from 'array' or jsonb_array_length(d -> 'targets') = 0 then
    raise exception 'The dataset contains no target habitation list';
  end if;

  update public.uploads set status = 'superseded' where status = 'published';
  update public.uploads set status = 'published', published_at = now() where id = p_upload_id;

  update public.app_state
     set current_upload_id = p_upload_id,
         original_filename = u.original_filename,
         uploaded_at       = u.uploaded_at,
         latest_data_date  = u.latest_data_date,
         records_processed = u.records_processed,
         version           = version + 1,
         updated_at        = now()
   where id;

  -- keep only the most recent `keep` superseded datasets (upload rows stay as history)
  delete from public.datasets
   where upload_id in (select id from public.uploads
                        where status = 'superseded'
                        order by uploaded_at desc
                        offset keep);
end;
$$;

create or replace function public.mark_upload_failed(p_upload_id uuid, p_message text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only administrators can do this' using errcode = '42501';
  end if;
  update public.uploads
     set status = 'failed', error_message = left(coalesce(p_message, 'Unknown error'), 2000)
   where id = p_upload_id and status = 'processing';
  delete from public.datasets where upload_id = p_upload_id
     and not exists (select 1 from public.app_state s where s.current_upload_id = p_upload_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Granting access (run from the SQL editor only)
--    select public.grant_role('someone@example.com', 'admin');
--    select public.grant_role('someone@example.com', 'viewer');
--    select public.grant_role('someone@example.com', 'pending');   -- revoke access
-- ---------------------------------------------------------------------
create or replace function public.grant_role(p_email text, p_role text)
returns text
language plpgsql security definer
set search_path = public
as $$
declare n int;
begin
  if p_role not in ('admin', 'viewer', 'pending') then
    raise exception 'Role must be admin, viewer or pending';
  end if;
  update public.profiles set role = p_role where lower(email) = lower(trim(p_email));
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'No user with email % exists yet. Create the user first (Authentication > Users).', p_email;
  end if;
  return p_email || ' is now ' || p_role;
end;
$$;

-- Function permissions
revoke all on function public.publish_upload(uuid)             from public, anon;
revoke all on function public.mark_upload_failed(uuid, text)   from public, anon;
revoke all on function public.grant_role(text, text)           from public, anon, authenticated;
revoke all on function public.handle_new_user()                from public, anon, authenticated;
revoke all on function public.app_role()                       from public, anon;
revoke all on function public.is_admin()                       from public, anon;
revoke all on function public.has_access()                     from public, anon;
grant execute on function public.publish_upload(uuid)           to authenticated;
grant execute on function public.mark_upload_failed(uuid, text) to authenticated;
grant execute on function public.app_role()                     to authenticated;
grant execute on function public.is_admin()                     to authenticated;
grant execute on function public.has_access()                   to authenticated;

-- ---------------------------------------------------------------------
-- 8. Storage: private bucket that keeps the original uploaded workbooks
--    (admins only). Not needed for the dashboard to work; it is an audit copy.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('workbooks', 'workbooks', false)
on conflict (id) do nothing;

drop policy if exists workbooks_admin_select on storage.objects;
create policy workbooks_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'workbooks' and public.is_admin());

drop policy if exists workbooks_admin_insert on storage.objects;
create policy workbooks_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'workbooks' and public.is_admin());

-- ---------------------------------------------------------------------
-- 9. Realtime: tell open dashboards when app_state changes
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_state') then
    alter publication supabase_realtime add table public.app_state;
  end if;
end $$;
