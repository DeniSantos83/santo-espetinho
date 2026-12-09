-- Homologação. Não conectar a cancelamentos antes de validar os fluxos.
begin;
create function app_private.estornar_saida_estoque(p_movimento uuid,p_unidades bigint,p_motivo text)
returns void language plpgsql set search_path='' as $$
declare
 m app_private.estoque_movimentacoes%rowtype;
 devolvido bigint;
 saldo integer;
begin
 if p_unidades is null or p_unidades<=0 or nullif(btrim(p_motivo),'') is null then
   raise exception 'Quantidade e motivo do estorno obrigatórios';
 end if;
 select * into m from app_private.estoque_movimentacoes
 where id=p_movimento and tipo='saida' for update;
 if not found then raise exception 'Saída original não encontrada'; end if;
 select coalesce(sum(quantidade_fisica),0) into devolvido
 from app_private.estoque_movimentacoes where movimento_original_id=m.id and tipo='estorno';
 if p_unidades > -m.quantidade_fisica-devolvido then
   raise exception 'Estorno superior ao saldo da saída original';
 end if;
 select estoque_disponivel into saldo from public.produtos
 where id=m.produto_base_id for update;
 if not found or saldo is null then raise exception 'Estoque original indisponível'; end if;
 if saldo::bigint+p_unidades>2147483647 then raise exception 'Limite de estoque excedido'; end if;
 update public.produtos set estoque_disponivel=saldo+p_unidades::integer where id=m.produto_base_id;
 insert into app_private.estoque_movimentacoes
 (produto_base_id,produto_vendido_id,item_origem_id,comanda_id,tipo,quantidade_fisica,fator,saldo_anterior,saldo_posterior,movimento_original_id,operador_auth_id,motivo)
 values (m.produto_base_id,m.produto_vendido_id,m.item_origem_id,m.comanda_id,'estorno',p_unidades,m.fator,saldo,saldo+p_unidades::integer,m.id,auth.uid(),p_motivo);
end; $$;
revoke all on function app_private.estornar_saida_estoque(uuid,bigint,text) from public,anon,authenticated;
commit;
-- Rotina interna, ainda sem chamadas pelos fluxos de cancelamento.
-- Transferências não devem gerar estorno nem novo consumo.
