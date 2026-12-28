-- Radar de mercado: pesquisas da IA sobre o que está em alta em impressão 3D. A função market-radar grava; o app só lê.

-- Quem pode usar a chave da OpenAI do projeto. Só se altera pelo painel do Supabase, para uma conta nova não gastar o crédito.
create table if not exists public.buzzy_market_radar_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  weekly boolean not null default true,
  monthly_limit integer not null default 10 check (monthly_limit between 0 and 100)
);
alter table public.buzzy_market_radar_access enable row level security;
revoke all on public.buzzy_market_radar_access from public, anon, authenticated;
grant select, insert, update, delete on public.buzzy_market_radar_access to service_role;

create table if not exists public.buzzy_market_radar (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  result jsonb check (octet_length(result::text) <= 100000),
  error text check (char_length(error) <= 300)
);
create index if not exists buzzy_market_radar_user on public.buzzy_market_radar (user_id, id desc);
alter table public.buzzy_market_radar enable row level security;
revoke all on public.buzzy_market_radar from public, anon, authenticated;
grant select on public.buzzy_market_radar to authenticated;
grant select, update on public.buzzy_market_radar to service_role;

drop policy if exists buzzy_market_radar_select_own on public.buzzy_market_radar;
create policy buzzy_market_radar_select_own on public.buzzy_market_radar for select to authenticated
  using ((select auth.uid()) = user_id);

-- Reserva uma pesquisa. Falhas contam no limite, porque a OpenAI pode ter cobrado.
create or replace function public.buzzy_market_radar_claim(target uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  allowed integer;
  run bigint;
begin
  select monthly_limit into allowed from public.buzzy_market_radar_access where user_id = target for update;
  if allowed is null then return jsonb_build_object('refused', 'access'); end if;
  -- A função para em 150 segundos: depois disso, uma pesquisa sem fim não volta mais.
  update public.buzzy_market_radar set status = 'failed', error = 'A pesquisa foi interrompida.'
    where user_id = target and status = 'running' and created_at < now() - interval '5 minutes';
  if exists (select 1 from public.buzzy_market_radar where user_id = target and status = 'running') then
    return jsonb_build_object('refused', 'running');
  end if;
  if (select count(*) from public.buzzy_market_radar where user_id = target
      and created_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') >= allowed then
    return jsonb_build_object('refused', 'limit');
  end if;
  insert into public.buzzy_market_radar (user_id) values (target) returning id into run;
  return jsonb_build_object('id', run);
end $$;
revoke all on function public.buzzy_market_radar_claim(uuid) from public, anon, authenticated;
grant execute on function public.buzzy_market_radar_claim(uuid) to service_role;

-- A função lê os nomes dos favoritos para procurar o preço deles.
grant select on public.buzzy_data to service_role;

-- Confere a senha do agendamento, que o próprio banco gera e guarda no Vault: ninguém precisa ver nem copiar.
-- $1, e não o nome: a view do Vault também tem uma coluna secret.
create or replace function public.buzzy_market_radar_is_schedule(secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets as saved where saved.name = 'radar_secret'
    and extensions.digest(saved.decrypted_secret, 'sha256') = extensions.digest($1, 'sha256'));
$$;
revoke all on function public.buzzy_market_radar_is_schedule(text) from public, anon, authenticated;
grant execute on function public.buzzy_market_radar_is_schedule(text) to service_role;
