-- Nova leitura do KDS identifica a comanda sem alterar a API anterior.
create or replace function public.kds_listar_por_comanda(p_setor text)
returns table (
  id uuid, comanda_id uuid, setor text, produto_nome text, quantidade integer,
  observacao text, mesa_nome text, cliente_nome text, status text,
  criado_em timestamptz, concluido_em timestamptz, cancelado_em timestamptz,
  motivo_cancelamento text
)
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.usuarios
      where auth_id=auth.uid() and ativo and perfil in ('admin','gerente','producao')) then
    raise exception 'Acesso não autorizado';
  end if;
  if p_setor not in ('cozinha','churrasqueira') then
    raise exception 'Setor inválido';
  end if;
  return query
  select k.id,k.comanda_id,k.setor,k.produto_nome,k.quantidade,k.observacao,
         k.mesa_nome,k.cliente_nome,k.status,k.criado_em,k.concluido_em,
         k.cancelado_em,k.motivo_cancelamento
  from public.kds_pedidos k
  where k.setor=p_setor
    and (k.status='pendente' or k.criado_em >= now()-interval '1 day')
  order by case when k.status='pendente' then 0 else 1 end,k.criado_em asc
  limit 300;
end $$;
revoke all on function public.kds_listar_por_comanda(text) from public,anon;
grant execute on function public.kds_listar_por_comanda(text) to authenticated;
