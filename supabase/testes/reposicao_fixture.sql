-- Executar exclusivamente em PostgreSQL descartável e vazio.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.usuarios(id uuid primary key, auth_id uuid unique, nome text, ativo boolean, perfil text);
create table public.produtos(id uuid primary key, nome text, ativo boolean, estoque_disponivel integer, estoque_minimo integer, estoque_produto_base_id uuid, estoque_fator integer);
create schema app_private;
create table app_private.estoque_movimentacoes(
 id uuid primary key default gen_random_uuid(), produto_base_id uuid not null references public.produtos(id),
 tipo text, quantidade_fisica bigint, fator integer, saldo_anterior integer, saldo_posterior integer,
 operador_auth_id uuid, motivo text, criado_em timestamptz default now()
);
insert into public.usuarios values
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011','Admin',true,'admin'),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000012','Garçom',true,'garcom');
insert into public.produtos values ('00000000-0000-0000-0000-000000000021','Produto teste',true,35,5,null,null);
