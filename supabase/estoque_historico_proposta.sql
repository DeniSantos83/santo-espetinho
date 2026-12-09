-- Aplicar após estoque_movimentacoes_proposta.sql em homologação.
begin;
create function app_private.listar_movimentacoes_estoque(p_produto_id uuid default null)
returns table(id uuid, produto text, tipo text, quantidade_fisica bigint, saldo_anterior integer, saldo_posterior integer, operador text, motivo text, criado_em timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
 if auth.uid() is null or not exists (select 1 from public.usuarios u where u.auth_id=auth.uid() and u.ativo is true and u.perfil in ('admin','gerente')) then
 raise exception 'Acesso negado' using errcode='42501'; end if;
 return query select m.id,p.nome,m.tipo,m.quantidade_fisica,m.saldo_anterior,m.saldo_posterior,
 coalesce((select u.nome from public.usuarios u where u.auth_id=m.operador_auth_id limit 1),'Não identificado'),m.motivo,m.criado_em
 from app_private.estoque_movimentacoes m join public.produtos p on p.id=m.produto_base_id
 where p_produto_id is null or m.produto_base_id=p_produto_id
 order by m.criado_em desc,m.id desc limit 100;
end;
$$;
revoke all on function app_private.listar_movimentacoes_estoque(uuid) from public,anon,authenticated;
grant execute on function app_private.listar_movimentacoes_estoque(uuid) to authenticated;

create function public.listar_movimentacoes_estoque(p_produto_id uuid default null)
returns table(id uuid, produto text, tipo text, quantidade_fisica bigint, saldo_anterior integer, saldo_posterior integer, operador text, motivo text, criado_em timestamptz)
language sql security invoker set search_path='' as $$
 select * from app_private.listar_movimentacoes_estoque(p_produto_id);
$$;
revoke all on function public.listar_movimentacoes_estoque(uuid) from public,anon,authenticated;
grant execute on function public.listar_movimentacoes_estoque(uuid) to authenticated;
commit;
