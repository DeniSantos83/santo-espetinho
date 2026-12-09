-- Homologação. Depende de estoque_remocao_proposta.sql.
begin;
grant usage on schema app_private to authenticated;
grant execute on function app_private.remover_item_com_estoque(uuid,uuid,integer,integer,boolean,text)
 to authenticated;

create function public.remover_item_com_estoque(
 p_item uuid,p_comanda uuid,p_quantidade_atual integer,p_quantidade integer,p_devolver boolean,p_motivo text
) returns void language sql security invoker set search_path='' as $$
 select app_private.remover_item_com_estoque(p_item,p_comanda,p_quantidade_atual,p_quantidade,p_devolver,p_motivo);
$$;
revoke all on function public.remover_item_com_estoque(uuid,uuid,integer,integer,boolean,text)
 from public,anon,authenticated;
grant execute on function public.remover_item_com_estoque(uuid,uuid,integer,integer,boolean,text)
 to authenticated;
commit;
