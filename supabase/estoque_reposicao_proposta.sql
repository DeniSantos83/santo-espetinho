-- Homologação: aplicar somente após estoque_vinculado_proposta e estoque_movimentacoes_proposta.
begin;
create or replace function public.registrar_entrada_estoque(
 p_produto_id uuid, p_quantidade integer, p_fator integer, p_motivo text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
 v_operador uuid := auth.uid();
 v_anterior integer;
 v_posterior integer;
 v_total bigint;
 v_movimento uuid;
begin
 if v_operador is null or not exists (
 select 1 from public.usuarios u where u.auth_id=v_operador and u.ativo is true and u.perfil in ('admin','gerente')
 ) then raise exception 'Acesso negado' using errcode='42501'; end if;
 if p_quantidade is null or p_quantidade <= 0 or p_fator is null or p_fator not between 1 and 10000 then
 raise exception 'Quantidade ou fator inválido'; end if;
 v_total := p_quantidade::bigint * p_fator;
 select p.estoque_disponivel into v_anterior from public.produtos p
 where p.id=p_produto_id and p.ativo is true and p.estoque_produto_base_id is null
 for update;
 if not found or v_anterior is null then raise exception 'Produto sem estoque próprio ativo'; end if;
 if v_anterior::bigint + v_total > 2147483647 then raise exception 'Limite de estoque excedido'; end if;
 v_posterior := v_anterior + v_total;
 update public.produtos set estoque_disponivel=v_posterior where id=p_produto_id;
 insert into app_private.estoque_movimentacoes
 (produto_base_id,tipo,quantidade_fisica,fator,saldo_anterior,saldo_posterior,operador_auth_id,motivo)
 values (p_produto_id,'entrada',v_total,p_fator,v_anterior,v_posterior,v_operador,nullif(trim(p_motivo),''))
 returning id into v_movimento;
 return jsonb_build_object('id',v_movimento,'saldo_anterior',v_anterior,'saldo_posterior',v_posterior,'quantidade_fisica',v_total);
end;
$$;
revoke all on function public.registrar_entrada_estoque(uuid,integer,integer,text) from public,anon,authenticated;
grant execute on function public.registrar_entrada_estoque(uuid,integer,integer,text) to authenticated;
commit;
