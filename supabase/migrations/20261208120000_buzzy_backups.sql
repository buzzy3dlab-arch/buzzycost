-- Cópias automáticas semanais dos dados de cada conta (as 4 mais recentes).
create table if not exists public.buzzy_backups (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2000000)
);

create index if not exists buzzy_backups_user_created on public.buzzy_backups (user_id, created_at desc);

alter table public.buzzy_backups enable row level security;
revoke all on public.buzzy_backups from public, anon, authenticated;
grant select, insert, delete on public.buzzy_backups to authenticated;

drop policy if exists buzzy_backups_select_own on public.buzzy_backups;
drop policy if exists buzzy_backups_insert_own on public.buzzy_backups;
drop policy if exists buzzy_backups_delete_own on public.buzzy_backups;
create policy buzzy_backups_select_own on public.buzzy_backups for select to authenticated
  using ((select auth.uid()) = user_id);
create policy buzzy_backups_insert_own on public.buzzy_backups for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy buzzy_backups_delete_own on public.buzzy_backups for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Uma cópia por semana: ignora a nova se já existe uma com menos de 6 dias (ex.: duas abas abertas).
create or replace function public.buzzy_backups_weekly() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  if exists (select 1 from public.buzzy_backups
             where user_id = new.user_id and created_at > now() - interval '6 days') then
    return null;
  end if;
  return new;
end $$;

-- Mantém só as 4 cópias mais recentes de cada conta.
create or replace function public.buzzy_backups_prune() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.buzzy_backups
  where user_id = new.user_id
    and id not in (select id from public.buzzy_backups where user_id = new.user_id
                   order by created_at desc, id desc limit 4);
  return null;
end $$;

drop trigger if exists buzzy_backups_weekly on public.buzzy_backups;
create trigger buzzy_backups_weekly before insert on public.buzzy_backups
  for each row execute function public.buzzy_backups_weekly();

drop trigger if exists buzzy_backups_prune on public.buzzy_backups;
create trigger buzzy_backups_prune after insert on public.buzzy_backups
  for each row execute function public.buzzy_backups_prune();
