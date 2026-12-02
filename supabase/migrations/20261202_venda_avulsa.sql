-- Venda avulsa usa a estrutura de comandas fechadas, sem mesa.
alter table public.comandas
  add column if not exists tipo_venda text not null default 'mesa';
alter table public.comandas
  drop constraint if exists comandas_tipo_venda_check;
alter table public.comandas
  add constraint comandas_tipo_venda_check
  check (tipo_venda in ('mesa','avulsa'));

create or replace function public.registrar_venda_avulsa(
  p_itens jsonb,
  p_forma_pagamento text
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_usuario uuid;
  v_comanda uuid;
  v_item jsonb;
  v_produto public.produtos%rowtype;
  v_quantidade integer;
  v_total numeric := 0;
  v_subtotal numeric;
begin
  if auth.uid() is null or app_private.perfil_atual() not in ('admin','gerente') then
    raise exception 'Somente a gerência pode registrar vendas avulsas';
  end if;
  select id into v_usuario from public.usuarios
   where auth_id = auth.uid() and ativo = true limit 1;
  if v_usuario is null then raise exception 'Funcionário ativo não encontrado'; end if;
  if p_forma_pagamento not in ('pix','dinheiro','debito','credito') then
    raise exception 'Forma de pagamento inválida';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array'
     or jsonb_array_length(p_itens) = 0
     or jsonb_array_length(p_itens) > 100 then
    raise exception 'Informe de 1 a 100 itens';
  end if;

  insert into public.comandas
    (mesa_id, garcom_id, usuario_id, cliente, status, tipo_venda,
     forma_pagamento, aberta_em)
  values (null, v_usuario, v_usuario, null, 'aberta', 'avulsa',
          p_forma_pagamento, now())
  returning id into v_comanda;

  for v_item in select value from jsonb_array_elements(p_itens)
  loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item->>'produto_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(v_item->>'quantidade','') !~ '^[0-9]+$' then
      raise exception 'Item inválido';
    end if;
    v_quantidade := (v_item->>'quantidade')::integer;
    if v_quantidade < 1 or v_quantidade > 99 then
      raise exception 'Quantidade permitida: 1 a 99 por produto';
    end if;

    select * into v_produto from public.produtos
     where id = (v_item->>'produto_id')::uuid and ativo = true
       and disponivel = true;
    if not found then raise exception 'Produto inexistente ou indisponível'; end if;
    v_subtotal := round(v_produto.preco * v_quantidade, 2);
    insert into public.comanda_itens
      (comanda_id, produto_id, garcom_id, quantidade, preco_unitario)
    values (v_comanda, v_produto.id, v_usuario, v_quantidade, v_produto.preco);
    v_total := v_total + v_subtotal;
  end loop;
  if v_total <= 0 then raise exception 'Valor total deve ser positivo'; end if;

  update public.comandas
     set status='fechada', fechada_em=now(), total=v_total,
         subtotal=v_total, subtotal_consumo=v_total, total_final=v_total,
         quantidade_pessoas=1, valor_por_pessoa=v_total
   where id=v_comanda;

  insert into public.pagamentos (comanda_id, valor, forma_pagamento)
  values (v_comanda, v_total, p_forma_pagamento);

  return v_comanda;
end;
$$;
revoke all on function public.registrar_venda_avulsa(jsonb,text) from public, anon;
grant execute on function public.registrar_venda_avulsa(jsonb,text) to authenticated;
