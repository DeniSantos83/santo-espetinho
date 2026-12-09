-- Homologação. Preserva os IDs dos itens ao mover comandas ou juntar mesas.
begin;
create function app_private.mover_comandas_mesa(
 p_comanda uuid, p_origem uuid, p_destino uuid, p_comanda_destino uuid default null
) returns void language plpgsql security definer set search_path='' as $$
declare
 origem public.mesas%rowtype;
 destino public.mesas%rowtype;
begin
 if auth.uid() is null or coalesce(app_private.perfil_atual(),'') not in ('admin','gerente') then
   raise exception 'Operação não autorizada' using errcode='42501';
 end if;
 if p_comanda is null or p_origem is null or p_destino is null or p_origem=p_destino then
   raise exception 'Selecione mesas diferentes';
 end if;

 perform 1 from public.mesas where id in (p_origem,p_destino) order by id for update;
 select * into origem from public.mesas where id=p_origem;
 select * into destino from public.mesas where id=p_destino;
 if origem.ativa is distinct from true or destino.ativa is distinct from true
   or origem.mesa_principal_id is not null or origem.grupo_mesas_id is not null
   or destino.mesa_principal_id is not null
   or (p_comanda_destino is null and destino.grupo_mesas_id is not null) then
   raise exception 'As mesas selecionadas estão indisponíveis para esta operação';
 end if;

 perform 1 from public.comandas where mesa_id in (p_origem,p_destino) and status='aberta'
   order by id for update;
 if not exists(select 1 from public.comandas where id=p_comanda and mesa_id=p_origem and status='aberta')
   or (select count(*) from public.comandas where mesa_id=p_origem and status='aberta')<>1 then
   raise exception 'A mesa de origem deve ter uma única comanda aberta';
 end if;

 if p_comanda_destino is null then
   if destino.status<>'livre' or exists(select 1 from public.comandas where mesa_id=p_destino and status='aberta') then
     raise exception 'A mesa de destino deixou de estar livre';
   end if;
   update public.comandas set mesa_id=p_destino where id=p_comanda;
   update public.kds_pedidos set mesa_nome='Mesa '||destino.numero::text
     where comanda_id=p_comanda and status='pendente';
   update public.mesas set status='ocupada' where id=p_destino;
   update public.mesas set status='livre' where id=p_origem;
 else
   if not exists(select 1 from public.comandas where id=p_comanda_destino and mesa_id=p_destino and status='aberta')
     or (select count(*) from public.comandas where mesa_id=p_destino and status='aberta')<>1 then
     raise exception 'A mesa de destino deve ter uma única comanda aberta';
   end if;
   update public.comanda_itens set comanda_id=p_comanda_destino where comanda_id=p_comanda;
   update public.comanda_ajustes set comanda_id=p_comanda_destino where comanda_id=p_comanda;
   update public.kds_pedidos set comanda_id=p_comanda_destino,mesa_nome='Mesa '||destino.numero::text
     where comanda_id=p_comanda and status='pendente';
   perform public.recalcular_valores_comanda(p_comanda);
   perform public.recalcular_valores_comanda(p_comanda_destino);
   update public.comandas set status='cancelada',fechada_em=now(),
     observacoes=concat_ws(E'\n',nullif(btrim(observacoes),''),'Comanda unificada com Mesa '||destino.numero::text||'.')
     where id=p_comanda;
   update public.mesas set status='ocupada',grupo_mesas_id=p_destino where id=p_destino;
   update public.mesas set status='ocupada',mesa_principal_id=p_destino,grupo_mesas_id=p_destino
     where id=p_origem;
 end if;
end; $$;

create function public.mover_comandas_mesa(
 p_comanda uuid, p_origem uuid, p_destino uuid, p_comanda_destino uuid default null
) returns void language sql security invoker set search_path='' as $$
 select app_private.mover_comandas_mesa(p_comanda,p_origem,p_destino,p_comanda_destino);
$$;
revoke all on function app_private.mover_comandas_mesa(uuid,uuid,uuid,uuid),
 public.mover_comandas_mesa(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.mover_comandas_mesa(uuid,uuid,uuid,uuid),
 public.mover_comandas_mesa(uuid,uuid,uuid,uuid) to authenticated;
create function app_private.transferir_item_comanda(
 p_item_id uuid, p_comanda_origem_id uuid, p_comanda_destino_id uuid,
 p_quantidade_atual integer, p_quantidade integer
) returns void language plpgsql security definer set search_path='' as $$
declare
 i public.comanda_itens%rowtype;
 origem public.comandas%rowtype;
 destino public.comandas%rowtype;
 novo_item uuid;
 lote record;
 unidades_movidas integer;
 restante integer := p_quantidade;
begin
 if auth.uid() is null or coalesce(app_private.perfil_atual(),'') not in ('admin','gerente','garcom') then
   raise exception 'Operação não autorizada' using errcode='42501';
 end if;
 if p_comanda_origem_id is null or p_comanda_destino_id is null
   or p_comanda_origem_id=p_comanda_destino_id or p_quantidade is null or p_quantidade<=0
   or p_quantidade_atual is null or p_quantidade>p_quantidade_atual then
   raise exception 'Informe o destino e uma quantidade válida';
 end if;

 perform 1 from public.comandas where id in (p_comanda_origem_id,p_comanda_destino_id) order by id for update;
 select * into origem from public.comandas where id=p_comanda_origem_id;
 select * into destino from public.comandas where id=p_comanda_destino_id;
 if origem.mesa_id is null or origem.mesa_id is distinct from destino.mesa_id
   or origem.status is distinct from 'aberta' or destino.status is distinct from 'aberta' then
   raise exception 'Selecione comandas abertas na mesma mesa';
 end if;
 select * into i from public.comanda_itens where id=p_item_id and comanda_id=p_comanda_origem_id for update;
 if not found or i.quantidade is distinct from p_quantidade_atual then
   raise exception 'O item foi alterado. Atualize a comanda e tente novamente';
 end if;

 if p_quantidade=i.quantidade then
   update public.comanda_itens set comanda_id=destino.id where id=i.id;
   update public.kds_pedidos set comanda_id=destino.id,cliente_nome=destino.cliente
     where item_origem_id=i.id and status='pendente';
 else
   if exists(select 1 from public.kds_pedidos where item_origem_id=i.id)
     or exists(select 1 from public.produtos where id=i.produto_id and setor_preparo<>'nenhum') then
     raise exception 'Transfira o item inteiro quando houver controle de preparo';
   end if;

   novo_item:=gen_random_uuid();
   insert into app_private.estoque_divisoes_item values (novo_item);
   insert into public.comanda_itens(id,comanda_id,produto_id,garcom_id,quantidade,preco_unitario,observacao,status,criado_em)
   values (novo_item,destino.id,i.produto_id,i.garcom_id,p_quantidade,i.preco_unitario,i.observacao,i.status,i.criado_em);
   update public.comanda_itens set quantidade=i.quantidade-p_quantidade where id=i.id;
   for lote in
     select l.* from app_private.estoque_lotes_item l
     join app_private.estoque_movimentacoes s on s.id=l.movimento_id
     where l.item_id=i.id order by s.criado_em desc,s.id desc for update of l
   loop
     exit when restante=0;
     unidades_movidas:=least(restante,lote.unidades);
     if unidades_movidas=lote.unidades then
       update app_private.estoque_lotes_item set item_id=novo_item where item_id=i.id and movimento_id=lote.movimento_id;
     else
       update app_private.estoque_lotes_item set unidades=lote.unidades-unidades_movidas
         where item_id=i.id and movimento_id=lote.movimento_id;
       insert into app_private.estoque_lotes_item values (novo_item,lote.movimento_id,unidades_movidas);
     end if;
     restante:=restante-unidades_movidas;
   end loop;
 end if;
 perform public.recalcular_valores_comanda(origem.id);
 perform public.recalcular_valores_comanda(destino.id);
end; $$;

create function public.transferir_item_comanda(
 p_item_id uuid, p_comanda_origem_id uuid, p_comanda_destino_id uuid,
 p_quantidade_atual integer, p_quantidade integer
) returns void language sql security invoker set search_path='' as $$
 select app_private.transferir_item_comanda(p_item_id,p_comanda_origem_id,p_comanda_destino_id,p_quantidade_atual,p_quantidade);
$$;
revoke all on function app_private.transferir_item_comanda(uuid,uuid,uuid,integer,integer),
 public.transferir_item_comanda(uuid,uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function app_private.transferir_item_comanda(uuid,uuid,uuid,integer,integer),
 public.transferir_item_comanda(uuid,uuid,uuid,integer,integer) to authenticated;
commit;
