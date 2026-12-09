-- Homologação: depende das propostas de movimentações e estorno.
begin;
create function app_private.remover_item_com_estoque(p_item uuid,p_quantidade integer,p_devolver boolean,p_motivo text)
returns void language plpgsql security definer set search_path='' as $$
declare
 i public.comanda_itens%rowtype;
 m record;
 restante integer;
 unidades integer;
begin
 if auth.uid() is null or coalesce(app_private.perfil_atual(),'') not in ('admin','gerente') then
 raise exception 'Operação não autorizada' using errcode='42501'; end if;
 if p_quantidade is null or p_quantidade<=0 or p_devolver is null or nullif(btrim(p_motivo),'') is null then
 raise exception 'Informe quantidade, devolução e motivo'; end if;
 select * into i from public.comanda_itens where id=p_item for update;
 if not found or p_quantidade>i.quantidade then raise exception 'Quantidade inválida'; end if;
 perform 1 from public.comandas where id=i.comanda_id and status='aberta' for update;
 if not found then raise exception 'Comanda não está aberta'; end if;
 -- Nesta versão, devolução somente integral, para evitar atribuir
 -- baixas antigas ou remoções sem devolução ao lote errado.
 if p_devolver then
 if p_quantidade<>i.quantidade then raise exception 'Devolução parcial ainda não homologada'; end if;
 restante:=i.quantidade;
 for m in select s.id,s.fator,s.quantidade_fisica,
 coalesce((select sum(e.quantidade_fisica) from app_private.estoque_movimentacoes e where e.movimento_original_id=s.id and e.tipo='estorno'),0) as devolvido
 from app_private.estoque_movimentacoes s where s.item_origem_id=i.id and s.tipo='saida'
 order by s.criado_em desc,s.id
 loop
 unidades:=((-m.quantidade_fisica-m.devolvido)/m.fator)::integer;
 if unidades>restante then raise exception 'Histórico incompatível com quantidade atual'; end if;
 if unidades>0 then
 perform app_private.estornar_saida_estoque(m.id,unidades::bigint*m.fator,p_motivo);
 restante:=restante-unidades;
 end if;
 end loop;
 if restante<>0 then raise exception 'Histórico insuficiente para devolução segura'; end if;
 end if;
 if p_quantidade=i.quantidade then delete from public.comanda_itens where id=i.id;
 else update public.comanda_itens set quantidade=quantidade-p_quantidade where id=i.id; end if;
end; $$;
revoke all on function app_private.remover_item_com_estoque(uuid,integer,boolean,text) from public,anon,authenticated;
commit;
-- Não expor ainda: integrar auditoria de remoção sem devolução,
-- bloquear caminhos alternativos, validar ordem de locks e transferências.
