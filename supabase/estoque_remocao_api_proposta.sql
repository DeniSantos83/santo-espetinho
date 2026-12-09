-- Homologação. Depende de estoque_remocao_proposta.sql.
-- Não publicar antes de validar caminhos alternativos e permissões.
begin;
-- A função privada já verifica autenticação e perfil.
grant usage on schema app_private to authenticated;
grant execute on function app_private.remover_item_com_estoque(uuid,integer,boolean,text) to authenticated;
create function public.remover_item_com_estoque(p_item uuid,p_quantidade integer,p_devolver boolean,p_motivo text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or coalesce(app_private.perfil_atual(),'') not in ('admin','gerente') then
 raise exception 'Operação não autorizada' using errcode='42501'; end if;
 perform app_private.remover_item_com_estoque(p_item,p_quantidade,p_devolver,p_motivo);
end; $$;
revoke all on function public.remover_item_com_estoque(uuid,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.remover_item_com_estoque(uuid,integer,boolean,text) to authenticated;
commit;
