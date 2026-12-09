-- Executar após venda_concorrencia.sh, exclusivamente no banco descartável.
alter table app_private.estoque_movimentacoes add column movimento_original_id uuid;
alter table public.produtos add column preco numeric default 10, add column disponivel boolean default true;
create function app_private.perfil_atual() returns text language sql stable security definer set search_path='' as $$ select perfil from public.usuarios where auth_id=auth.uid() and ativo $$;
create table public.comandas(id uuid primary key default gen_random_uuid(), mesa_id uuid, garcom_id uuid, usuario_id uuid, cliente text, status text, forma_pagamento text, aberta_em timestamptz, fechada_em timestamptz, total numeric, subtotal numeric, subtotal_consumo numeric, total_final numeric, quantidade_pessoas integer, valor_por_pessoa numeric);
create table public.comanda_itens(id uuid primary key default gen_random_uuid(), comanda_id uuid references public.comandas, produto_id uuid, garcom_id uuid, quantidade integer, preco_unitario numeric);
create function public.recalcular_valores_comanda(id_comanda uuid) returns void language sql
as $$ update public.comandas c
 set total=(select coalesce(sum(i.quantidade*i.preco_unitario),0) from public.comanda_itens i where i.comanda_id=c.id)
 where c.id=id_comanda $$;
create table public.pagamentos(comanda_id uuid references public.comandas, valor numeric, forma_pagamento text);
grant usage on schema app_private,auth to authenticated;
grant execute on function app_private.perfil_atual() to authenticated;
grant select on public.usuarios,public.produtos to authenticated;
grant select,insert,update on public.comandas,public.comanda_itens,public.pagamentos to authenticated;
\ir ../estoque_estorno_proposta.sql
\ir ../migrations/20261202_venda_avulsa.sql
create trigger debito_teste before insert or update of quantidade on public.comanda_itens for each row execute function app_private.debitar_estoque_item();
\ir ../estoque_remocao_proposta.sql
\ir ../estoque_remocao_api_proposta.sql
begin;
do $$ declare m uuid; begin
 select id into strict m from app_private.estoque_movimentacoes where tipo='saida';
 perform app_private.estornar_saida_estoque(m,24,'teste');
 begin
  perform app_private.estornar_saida_estoque(m,1,'duplicado');
  raise exception 'Estorno duplicado aceito';
 exception when raise_exception then
  if sqlerrm <> 'Estorno superior ao saldo da saída original' then raise; end if;
 end;
 if (select estoque_disponivel from public.produtos where id='00000000-0000-0000-0000-000000000021') <> 215 then raise exception 'Saldo estorno incorreto'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
select public.registrar_venda_avulsa('[{"produto_id":"00000000-0000-0000-0000-000000000022","quantidade":2}]','pix');
reset role;
do $$ declare c uuid; d uuid; begin
 select id into strict c from public.comandas where tipo_venda='avulsa' and status='fechada' and total=20;
 if (select count(*) from public.pagamentos where comanda_id=c and valor=20) <> 1 then raise exception 'Pagamento incorreto'; end if;
 if (select estoque_disponivel from public.produtos where id='00000000-0000-0000-0000-000000000021') <> 191 then raise exception 'Saldo balcão incorreto'; end if;
 insert into public.comandas(status) values ('aberta') returning id into d;
 update public.comanda_itens set comanda_id=d where comanda_id=c;
 if (select estoque_disponivel from public.produtos where id='00000000-0000-0000-0000-000000000021') <> 191 then raise exception 'Transferência alterou saldo'; end if;
end $$;
-- Venda com estoque insuficiente deve reverter inclusive os itens anteriores.
set local role authenticated;
do $$ begin
 begin
  perform public.registrar_venda_avulsa('[{"produto_id":"00000000-0000-0000-0000-000000000021","quantidade":1},{"produto_id":"00000000-0000-0000-0000-000000000022","quantidade":99}]','pix');
  raise exception 'Venda acima do estoque aceita';
 exception when raise_exception then
  if sqlerrm not like 'Estoque insuficiente:%' then raise; end if;
 end;
end $$;
reset role;
do $$ begin
 if (select estoque_disponivel from public.produtos where id='00000000-0000-0000-0000-000000000021') <> 191 then raise exception 'Venda rejeitada alterou estoque'; end if;
 if (select count(*) from public.comandas where tipo_venda='avulsa') <> 1 then raise exception 'Venda rejeitada deixou comanda'; end if;
 if (select count(*) from public.pagamentos) <> 1 then raise exception 'Venda rejeitada deixou pagamento'; end if;
end $$;
-- A divisão física continua ligada ao item mesmo após mudança de comanda.
select set_config('teste.item', (select id::text from public.comanda_itens), true);
select set_config('teste.comanda', (select comanda_id::text from public.comanda_itens), true);
set local role authenticated;
select public.remover_item_com_estoque(current_setting('teste.item')::uuid,current_setting('teste.comanda')::uuid,2,1,true,'devolução parcial');
do $$ begin
 begin
  perform public.remover_item_com_estoque(current_setting('teste.item')::uuid,current_setting('teste.comanda')::uuid,2,1,true,'tela desatualizada');
  raise exception 'Remoção repetida aceita';
 exception when raise_exception then
  if sqlerrm not like 'O item foi alterado.%' then raise; end if;
 end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
do $$ begin
 begin
  perform public.remover_item_com_estoque(current_setting('teste.item')::uuid,current_setting('teste.comanda')::uuid,1,1,true,'sem permissão');
  raise exception 'Estorno por garçom aceito';
 exception when insufficient_privilege then null;
 end;
end $$;
select public.remover_item_com_estoque(current_setting('teste.item')::uuid,current_setting('teste.comanda')::uuid,1,1,false,'produto consumido');
reset role;
do $$ begin
 if exists(select 1 from public.comanda_itens) then raise exception 'Item não removido'; end if;
 if (select estoque_disponivel from public.produtos where id='00000000-0000-0000-0000-000000000021') <> 203 then
  raise exception 'Saldo após devolução parcial e retirada sem devolução incorreto';
 end if;
 if (select count(*) from app_private.estoque_retiradas_item where not devolvido and motivo='produto consumido') <> 1 then
  raise exception 'Retirada sem devolução não auditada';
 end if;
end $$;
rollback;
