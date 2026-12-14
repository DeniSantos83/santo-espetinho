begin;

create table if not exists public.pedidos_balcao (
  id uuid primary key,
  numero bigint generated always as identity unique,
  cliente text check (length(cliente) <= 100),
  modalidade text not null check (modalidade in ('espetaria', 'deposito')),
  itens jsonb not null,
  total numeric not null check (total > 0),
  status text not null default 'aberto' check (status in ('aberto', 'pago', 'cancelado')),
  comanda_id uuid unique references public.comandas(id) on delete set null,
  criado_por uuid not null references public.usuarios(id),
  criado_em timestamptz not null default now()
);

alter table public.pedidos_balcao enable row level security;
revoke all on public.pedidos_balcao from public, anon, authenticated;
grant select on public.pedidos_balcao to authenticated;
create policy pedidos_balcao_consultar on public.pedidos_balcao
  for select to authenticated
  using ((select app_private.perfil_atual()) in ('admin', 'gerente'));

create index if not exists pedidos_balcao_abertos_idx
  on public.pedidos_balcao (numero) where status = 'aberto';

create function public.salvar_pedido_balcao(
  p_id uuid, p_cliente text, p_modalidade text, p_itens jsonb
) returns public.pedidos_balcao
language plpgsql security definer set search_path = ''
as $$
declare
  usuario uuid;
  pedido public.pedidos_balcao;
  produto public.produtos;
  item jsonb;
  quantidade integer;
  itens jsonb := '[]';
  total numeric := 0;
  deposito constant uuid := '0fecd1e1-4340-4417-873a-de8aaade05c2';
begin
  select id into usuario from public.usuarios
    where auth_id = auth.uid() and ativo and perfil in ('admin', 'gerente')
    limit 1;
  if usuario is null then raise exception 'Acesso restrito à gerência'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  select * into pedido from public.pedidos_balcao where id = p_id and criado_por = usuario;
  if found then return pedido; end if;

  if p_modalidade is null or p_modalidade not in ('espetaria', 'deposito') then
    raise exception 'Modalidade inválida';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' then raise exception 'Itens inválidos'; end if;
  if jsonb_array_length(p_itens) not between 1 and 100 then raise exception 'Informe de 1 a 100 itens'; end if;

  for item in select value from jsonb_array_elements(p_itens)
  loop
    if coalesce(item->>'quantidade', '') !~ '^[1-9][0-9]?$' then raise exception 'Quantidade inválida'; end if;
    quantidade := (item->>'quantidade')::integer;
    select * into produto from public.produtos
      where id = (item->>'produto_id')::uuid and ativo and disponivel;
    if not found then raise exception 'Produto indisponível'; end if;
    if (p_modalidade = 'deposito') <> (produto.categoria_id is not distinct from deposito) then
      raise exception 'Produto incompatível com a modalidade';
    end if;
    if produto.estoque_disponivel < quantidade then
      raise exception 'Estoque insuficiente para %', produto.nome;
    end if;
    if itens @> jsonb_build_array(jsonb_build_object('produto_id', produto.id)) then
      raise exception 'Produto repetido no pedido';
    end if;
    itens := itens || jsonb_build_array(jsonb_build_object(
      'produto_id', produto.id, 'quantidade', quantidade, 'nome', produto.nome, 'preco', produto.preco));
    total := total + round(produto.preco * quantidade, 2);
  end loop;

  insert into public.pedidos_balcao (id, cliente, modalidade, itens, total, criado_por)
    values (p_id, nullif(btrim(p_cliente), ''), p_modalidade, itens, total, usuario)
    returning * into pedido;
  return pedido;
end;
$$;

create function public.finalizar_pedido_balcao(p_id uuid, p_forma_pagamento text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  pedido public.pedidos_balcao;
  comanda uuid;
  item jsonb;
  produto public.produtos;
  quantidade integer;
begin
  if auth.uid() is null or coalesce(app_private.perfil_atual(), '') not in ('admin', 'gerente') then
    raise exception 'Acesso restrito à gerência';
  end if;
  if p_forma_pagamento is null or p_forma_pagamento not in ('pix', 'dinheiro', 'debito', 'credito') then
    raise exception 'Forma de pagamento inválida';
  end if;

  select * into pedido from public.pedidos_balcao where id = p_id for update;
  if not found then raise exception 'Pedido não encontrado'; end if;
  if pedido.status = 'pago' then
    if pedido.comanda_id is null then raise exception 'A comanda original deste pedido foi removida'; end if;
    return pedido.comanda_id;
  end if;
  if pedido.status <> 'aberto' then raise exception 'O pedido não está em aberto'; end if;

  for item in select value from jsonb_array_elements(pedido.itens) order by value->>'produto_id'
  loop
    quantidade := (item->>'quantidade')::integer;
    select * into produto from public.produtos
      where id = (item->>'produto_id')::uuid and ativo and disponivel for update;
    if not found then raise exception 'Produto indisponível: %', item->>'nome'; end if;
    if produto.preco is distinct from (item->>'preco')::numeric then
      raise exception 'O preço de % mudou. Refazer o pedido antes de cobrar.', produto.nome;
    end if;
    if produto.estoque_disponivel < quantidade then
      raise exception 'Estoque insuficiente para %', produto.nome;
    end if;
  end loop;

  comanda := public.registrar_venda_avulsa(pedido.itens, p_forma_pagamento);
  update public.comandas
    set cliente = concat('Balcão ', lpad(pedido.numero::text, greatest(3, length(pedido.numero::text)), '0'),
      case when pedido.cliente is not null then ' · ' || pedido.cliente end)
    where id = comanda;
  update public.pedidos_balcao set status = 'pago', comanda_id = comanda where id = pedido.id;
  return comanda;
end;
$$;

create function public.cancelar_pedido_balcao(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce(app_private.perfil_atual(), '') not in ('admin', 'gerente') then
    raise exception 'Acesso restrito à gerência';
  end if;
  update public.pedidos_balcao set status = 'cancelado'
    where id = p_id and status = 'aberto';
  if not found then raise exception 'O pedido não está em aberto'; end if;
end;
$$;

revoke all on function public.salvar_pedido_balcao(uuid, text, text, jsonb),
  public.finalizar_pedido_balcao(uuid, text), public.cancelar_pedido_balcao(uuid) from public, anon;
grant execute on function public.salvar_pedido_balcao(uuid, text, text, jsonb),
  public.finalizar_pedido_balcao(uuid, text), public.cancelar_pedido_balcao(uuid) to authenticated;

commit;
