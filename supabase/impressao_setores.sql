-- Revisar permissões e testar antes de aplicar em produção.
begin;
create table if not exists public.fila_impressao (
  id uuid primary key default gen_random_uuid(),
  kds_pedido_id uuid not null unique references public.kds_pedidos(id) on delete restrict,
  comanda_id uuid not null,
  setor text not null check (setor in ('cozinha','churrasqueira')),
  dados jsonb not null,
  estado text not null default 'pendente' check (estado in ('pendente','processando','impresso','falha','cancelado')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.fila_impressao enable row level security;
revoke all on public.fila_impressao from anon, authenticated;
-- A fila não é exposta aos clientes até que a autorização do operador
-- e do serviço de impressão seja implementada e validada.
create index if not exists fila_impressao_estado_idx on public.fila_impressao(estado, criado_em);
commit;
