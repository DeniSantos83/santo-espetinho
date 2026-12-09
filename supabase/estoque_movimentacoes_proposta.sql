-- Proposta de homologação; não aplicar isoladamente em produção.
begin;
create table app_private.estoque_movimentacoes (
 id uuid primary key default gen_random_uuid(),
 produto_base_id uuid not null references public.produtos(id) on delete restrict,
 produto_vendido_id uuid references public.produtos(id) on delete restrict,
 item_origem_id uuid,
 comanda_id uuid,
 tipo text not null check (tipo in ('entrada','saida','estorno','ajuste')),
 quantidade_fisica bigint not null check (quantidade_fisica<>0),
 fator integer not null default 1 check (fator between 1 and 10000),
 saldo_anterior integer not null check (saldo_anterior>=0),
 saldo_posterior integer not null check (saldo_posterior>=0),
 movimento_original_id uuid references app_private.estoque_movimentacoes(id) on delete restrict,
 operador_auth_id uuid,
 motivo text,
 criado_em timestamptz not null default now(),
 check (saldo_posterior::bigint=saldo_anterior::bigint+quantidade_fisica),
 check ((tipo='saida' and quantidade_fisica<0) or (tipo in ('entrada','estorno') and quantidade_fisica>0) or tipo='ajuste'),
 check (tipo<>'estorno' or movimento_original_id is not null)
);
alter table app_private.estoque_movimentacoes enable row level security;
revoke all on app_private.estoque_movimentacoes from public,anon,authenticated;
create index estoque_mov_base_data_idx on app_private.estoque_movimentacoes(produto_base_id,criado_em);
create index estoque_mov_item_idx on app_private.estoque_movimentacoes(item_origem_id);
create index estoque_mov_original_idx on app_private.estoque_movimentacoes(movimento_original_id);
commit;
-- A integração deve inserir o movimento na mesma transação da alteração do saldo.
-- Estornos devem bloquear o movimento original e limitar a soma já estornada.
-- IDs de itens e comandas são preservados mesmo após exclusões operacionais.
