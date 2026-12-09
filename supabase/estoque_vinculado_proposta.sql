-- Proposta para homologação. Não executar isoladamente em produção.
begin;
alter table public.produtos
 add column estoque_produto_base_id uuid references public.produtos(id) on delete restrict,
 add column estoque_fator integer not null default 1,
 add constraint estoque_vinculo_formato check (
 (estoque_produto_base_id is null and estoque_fator=1)
 or (estoque_produto_base_id is not null and estoque_produto_base_id<>id
 and estoque_fator between 1 and 10000 and estoque_disponivel is null
 and categoria_id is not null and categoria_id in (
 '5e5a2f29-bcf2-4174-be73-8ae83a742fec','6f19169c-3f71-4284-acbf-46515d28f3f0','0fecd1e1-4340-4417-873a-de8aaade05c2'
 )));
create index produtos_estoque_base_idx on public.produtos(estoque_produto_base_id);
-- A configuração permanece bloqueada até a implementação conjunta
-- da validação de vínculos, débito transacional e estorno.
alter table public.produtos add constraint estoque_vinculo_em_homologacao
 check (estoque_produto_base_id is null);
commit;
