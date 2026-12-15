-- Impressora em tempo real: a ponte (um programa num computador na mesma rede da impressora) lê o status
-- da impressora e envia para a conta. A ponte usa uma chave própria, que só serve para enviar esse status:
-- ela não lê nem altera os dados do app.
create extension if not exists pgcrypto with schema extensions;

-- Chaves das pontes: o app guarda só o hash SHA-256 da chave; a chave fica no arquivo da ponte.
create table if not exists public.buzzy_printer_bridges (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  printer_id text not null check (char_length(printer_id) between 1 and 160),
  created_at timestamptz not null default now()
);

create index if not exists buzzy_printer_bridges_user on public.buzzy_printer_bridges (user_id, printer_id);

alter table public.buzzy_printer_bridges enable row level security;
revoke all on public.buzzy_printer_bridges from public, anon, authenticated;
grant select, insert, delete on public.buzzy_printer_bridges to authenticated;

drop policy if exists buzzy_printer_bridges_select_own on public.buzzy_printer_bridges;
drop policy if exists buzzy_printer_bridges_insert_own on public.buzzy_printer_bridges;
drop policy if exists buzzy_printer_bridges_delete_own on public.buzzy_printer_bridges;
create policy buzzy_printer_bridges_select_own on public.buzzy_printer_bridges for select to authenticated
  using ((select auth.uid()) = user_id);
create policy buzzy_printer_bridges_insert_own on public.buzzy_printer_bridges for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy buzzy_printer_bridges_delete_own on public.buzzy_printer_bridges for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Uma ponte nova substitui as anteriores da mesma impressora: o arquivo antigo para de funcionar.
create or replace function public.buzzy_printer_bridges_replace() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.buzzy_printer_bridges
  where user_id = new.user_id and printer_id = new.printer_id and token_hash <> new.token_hash;
  new.created_at := now();
  return new;
end $$;

drop trigger if exists buzzy_printer_bridges_replace on public.buzzy_printer_bridges;
create trigger buzzy_printer_bridges_replace before insert on public.buzzy_printer_bridges
  for each row execute function public.buzzy_printer_bridges_replace();

-- Último status enviado por impressora.
create table if not exists public.buzzy_printer_status (
  user_id uuid not null references auth.users(id) on delete cascade,
  printer_id text not null check (char_length(printer_id) between 1 and 160),
  status jsonb not null check (jsonb_typeof(status) = 'object' and octet_length(status::text) <= 8000),
  updated_at timestamptz not null default now(),
  primary key (user_id, printer_id)
);

alter table public.buzzy_printer_status enable row level security;
revoke all on public.buzzy_printer_status from public, anon, authenticated;
grant select, delete on public.buzzy_printer_status to authenticated;

drop policy if exists buzzy_printer_status_select_own on public.buzzy_printer_status;
drop policy if exists buzzy_printer_status_delete_own on public.buzzy_printer_status;
create policy buzzy_printer_status_select_own on public.buzzy_printer_status for select to authenticated
  using ((select auth.uid()) = user_id);
create policy buzzy_printer_status_delete_own on public.buzzy_printer_status for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Chamada pela ponte com a chave dela. Só grava o status da impressora ligada à chave.
create or replace function public.buzzy_printer_push(bridge_token text, printer_status jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
  printer text;
begin
  if bridge_token is null or bridge_token !~ '^[0-9a-f]{64}$'
      or jsonb_typeof(printer_status) is distinct from 'object'
      or octet_length(printer_status::text) > 8000 then
    raise invalid_parameter_value;
  end if;
  select bridge.user_id, bridge.printer_id into owner_id, printer
    from public.buzzy_printer_bridges as bridge
    where bridge.token_hash = encode(extensions.digest(bridge_token, 'sha256'), 'hex');
  if owner_id is null then
    raise insufficient_privilege using message = 'Bridge key not found';
  end if;
  insert into public.buzzy_printer_status (user_id, printer_id, status, updated_at)
    values (owner_id, printer, printer_status, now())
  on conflict (user_id, printer_id) do update set status = excluded.status, updated_at = excluded.updated_at;
end $$;

revoke all on function public.buzzy_printer_push(text, jsonb) from public;
grant execute on function public.buzzy_printer_push(text, jsonb) to anon, authenticated;
