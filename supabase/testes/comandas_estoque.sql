-- Executar pelo diretório supabase/testes, em banco descartável.
\ir estrutura_comandas.sql
insert into public.usuarios values
 ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000011','Admin',true,'admin'),
 ('10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000012','Gerente',true,'gerente'),
 ('10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000013','Garçom',true,'garcom'),
 ('10000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000014','Inativo',false,'admin');
insert into public.categorias values ('0fecd1e1-4340-4417-873a-de8aaade05c2','Depósito',true);
insert into public.produtos(id,nome,categoria_id,preco,estoque_disponivel) values
 ('20000000-0000-0000-0000-000000000001','Coca-Cola','0fecd1e1-4340-4417-873a-de8aaade05c2',5,100),
 ('20000000-0000-0000-0000-000000000002','Fardo de Coca-Cola','0fecd1e1-4340-4417-873a-de8aaade05c2',20,null);
insert into public.mesas(id,numero,status) values
 ('30000000-0000-0000-0000-000000000001',1,'ocupada'),
 ('30000000-0000-0000-0000-000000000002',2,'livre'),
 ('30000000-0000-0000-0000-000000000003',3,'ocupada');
insert into public.comandas(id,mesa_id) values
 ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001'),
 ('40000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000003');
insert into public.comanda_itens(id,comanda_id,produto_id,quantidade,preco_unitario) values
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',1,5);

\ir migracao_estoque_gerada.sql

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000011',true);
update public.produtos set estoque_produto_base_id='20000000-0000-0000-0000-000000000001',estoque_fator=6
 where id='20000000-0000-0000-0000-000000000002';
do $$ begin
 begin
  update public.produtos set estoque_disponivel=null where id='20000000-0000-0000-0000-000000000001';
  raise exception 'Alteração de estoque-base aceita';
 exception when raise_exception then
  if sqlerrm <> 'Remova os vínculos antes de alterar este estoque principal' then raise; end if;
 end;
 begin
  perform public.remover_item_com_estoque('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',1,1,true,'legado');
  raise exception 'Item legado estornado';
 exception when raise_exception then
  if sqlerrm <> 'Histórico insuficiente para devolução segura' then raise; end if;
 end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000013',true);
insert into public.comandas(id,mesa_id) values
 ('40000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001');
insert into public.comanda_itens(id,comanda_id,produto_id,quantidade,preco_unitario) values
 ('50000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002',4,20);

do $$ begin
 begin
  update public.comanda_itens set quantidade=3 where id='50000000-0000-0000-0000-000000000002';
  raise exception 'Redução direta aceita';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.mover_comandas_mesa('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002');
  raise exception 'Transferência de mesa por garçom aceita';
 exception when insufficient_privilege then null;
 end;
end $$;

select public.transferir_item_comanda('50000000-0000-0000-0000-000000000002',
 '40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',4,2);
select id as item_transferido from public.comanda_itens where comanda_id='40000000-0000-0000-0000-000000000002' \gset
select public.remover_item_com_estoque(:'item_transferido','40000000-0000-0000-0000-000000000002',2,1,false,'consumido');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000012',true);
select public.remover_item_com_estoque(:'item_transferido','40000000-0000-0000-0000-000000000002',1,1,true,'devolvido');
select public.cancelar_comanda_individual('40000000-0000-0000-0000-000000000002');
select public.mover_comandas_mesa('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002');
insert into public.comanda_ajustes(comanda_id,tipo,descricao,valor)
 values ('40000000-0000-0000-0000-000000000001','desconto','Ajuste de teste',2);
select public.mover_comandas_mesa('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002',
 '30000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000003');
do $$ begin
 begin
  perform public.abrir_comanda_na_mesa(null,'30000000-0000-0000-0000-000000000002',null);
  raise exception 'Nova conta aberta em mesa agrupada';
 exception when raise_exception then
  if sqlerrm not like 'Mesa agrupada.%' then raise; end if;
 end;
 if (select estoque_disponivel from public.produtos where id='20000000-0000-0000-0000-000000000001') is distinct from 81 then
  raise exception 'Saldo incorreto após divisão, retirada, transferência e junção';
 end if;
 if (select total_final from public.comandas where id='40000000-0000-0000-0000-000000000003') is distinct from 43 then
  raise exception 'Total incorreto após junção de mesas';
 end if;
end $$;
select public.fechar_comanda_individual('40000000-0000-0000-0000-000000000003',1);
do $$ begin
 if (select count(*) from public.mesas where numero in (2,3) and status='livre' and grupo_mesas_id is null)<>2 then
  raise exception 'As mesas unificadas ficaram ocupadas após o fechamento';
 end if;
end $$;
select public.registrar_venda_avulsa('[{"produto_id":"20000000-0000-0000-0000-000000000002","quantidade":1}]','dinheiro');
select public.registrar_entrada_estoque('20000000-0000-0000-0000-000000000001',1,6,'60000000-0000-0000-0000-000000000001','fardo');
select public.registrar_entrada_estoque('20000000-0000-0000-0000-000000000001',1,6,'60000000-0000-0000-0000-000000000001','fardo');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000014',true);
do $$ begin
 begin
  perform public.definir_disponibilidade_produto('20000000-0000-0000-0000-000000000001',false);
  raise exception 'Usuário inativo alterou disponibilidade';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.listar_movimentacoes_estoque();
  raise exception 'Usuário inativo consultou histórico';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$ begin
 if (select estoque_disponivel from public.produtos where id='20000000-0000-0000-0000-000000000001') is distinct from 81 then
  raise exception 'Saldo após fechamento, balcão e reposição incorreto';
 end if;
 if (select count(*) from app_private.estoque_movimentacoes where tipo='saida')<>2
    or (select count(*) from app_private.estoque_movimentacoes where tipo='estorno')<>1
    or (select count(*) from app_private.estoque_movimentacoes where tipo='entrada')<>1 then
   raise exception 'Histórico de estoque incompatível com os lançamentos';
 end if;
 if (select count(*) from public.pagamentos where forma_pagamento='dinheiro' and valor=20)<>1 then
  raise exception 'Pagamento de balcão convencional incorreto';
 end if;
 if exists(select 1 from app_private.estoque_divisoes_item) then
  raise exception 'Marcador de divisão não foi consumido';
 end if;
end $$;
rollback;
