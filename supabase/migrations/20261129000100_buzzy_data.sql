create table if not exists public.buzzy_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2000000),
  revision integer not null default 1 check (revision >= 1)
);

alter table public.buzzy_data enable row level security;
revoke all on public.buzzy_data from public, anon, authenticated;
grant select, insert, update on public.buzzy_data to authenticated;

drop policy if exists buzzy_select_own on public.buzzy_data;
drop policy if exists buzzy_insert_own on public.buzzy_data;
drop policy if exists buzzy_update_own on public.buzzy_data;
create policy buzzy_select_own on public.buzzy_data for select to authenticated
  using ((select auth.uid()) = user_id);
create policy buzzy_insert_own on public.buzzy_data for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy buzzy_update_own on public.buzzy_data for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
