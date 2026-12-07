-- Executar primeiro em ambiente de testes. Não altera comandas existentes.
begin;
alter table public.produtos
  add column if not exists escolher_ponto boolean,
  add column if not exists escolher_acompanhamento boolean,
  add column if not exists porcao_extra boolean not null default false;
-- NULL preserva a identificação automática até configuração explícita.
commit;
-- Conferência:
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='produtos'
and column_name in ('escolher_ponto','escolher_acompanhamento','porcao_extra');
