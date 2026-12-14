begin;

create or replace function public.ajustes_fechamento_garcom(p_comanda_id uuid)
returns setof public.comanda_ajustes
language sql stable security definer set search_path = ''
as $$
  select a.*
  from public.comanda_ajustes a
  join public.comandas c on c.id = a.comanda_id
  join public.usuarios u on u.id = coalesce(c.usuario_id, c.garcom_id)
  where c.id = p_comanda_id and c.status = 'aberta' and c.tipo_venda = 'mesa'
    and u.auth_id = auth.uid() and u.ativo and u.perfil = 'garcom';
$$;

create or replace function public.fechar_comanda_garcom(
  p_comanda_id uuid, p_quantidade_pessoas integer, p_forma_pagamento text, p_total_conferido numeric
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  comanda public.comandas%rowtype;
  mesa public.mesas%rowtype;
  consumo numeric;
  acrescimos numeric;
  descontos numeric;
  total_conta numeric;
begin
  if p_forma_pagamento is null or p_forma_pagamento not in ('pix', 'dinheiro', 'debito', 'credito') then
    raise exception 'Selecione a forma de pagamento recebida.';
  end if;
  if p_quantidade_pessoas is null or p_quantidade_pessoas not between 1 and 100 then
    raise exception 'Quantidade de pessoas inválida.';
  end if;

  select c.* into comanda from public.comandas c
  join public.usuarios u on u.id = coalesce(c.usuario_id, c.garcom_id)
  where c.id = p_comanda_id and c.tipo_venda = 'mesa' and c.mesa_id is not null
    and u.auth_id = auth.uid() and u.ativo and u.perfil = 'garcom'
  for update of c;
  if not found then raise exception 'Somente o garçom responsável pode fechar esta conta.'; end if;
  if comanda.status <> 'aberta' then raise exception 'Esta conta já foi fechada ou cancelada.'; end if;

  select * into mesa from public.mesas where id = comanda.mesa_id for update;
  if not found or mesa.mesa_principal_id is not null or mesa.grupo_mesas_id is not null
     or exists (select 1 from public.mesas where mesa_principal_id = mesa.id) then
    raise exception 'Peça à gerência para fechar a conta de mesas agrupadas.';
  end if;

  if exists (
    select 1 from public.infinitepay_tentativas t where t.comanda_id = comanda.id
      and (t.status = 'revisao' or (t.meio = 'checkout' and t.status = 'pendente'
        and (t.link_url is not null or t.criado_em > now() - interval '30 minutes')))
  ) then
    raise exception 'Há uma cobrança InfinitePay em andamento ou em revisão. Confira com a gerência.';
  end if;

  select sum(coalesce(i.subtotal, i.quantidade * i.preco_unitario)) into consumo
    from public.comanda_itens i where i.comanda_id = comanda.id;
  if consumo is null then raise exception 'Insira produtos antes de fechar a conta.'; end if;

  select coalesce(sum(a.valor) filter (where a.tipo = 'acrescimo'), 0),
         coalesce(sum(a.valor) filter (where a.tipo = 'desconto'), 0)
    into acrescimos, descontos
    from public.comanda_ajustes a where a.comanda_id = comanda.id;

  total_conta := round(greatest(consumo + acrescimos - descontos, 0), 2);
  if total_conta is distinct from round(p_total_conferido, 2) then
    raise exception 'O valor da conta mudou. Atualize os dados e confira o valor antes de fechar.';
  end if;

  update public.comandas set
    status = 'fechada', fechada_em = now(), forma_pagamento = p_forma_pagamento,
    total = consumo, subtotal = consumo, subtotal_consumo = consumo,
    total_acrescimos = acrescimos, total_descontos = descontos, total_final = total_conta,
    quantidade_pessoas = p_quantidade_pessoas, valor_por_pessoa = round(total_conta / p_quantidade_pessoas, 2)
    where id = comanda.id;

  if total_conta > 0 then
    insert into public.pagamentos(comanda_id, valor, forma_pagamento)
      values (comanda.id, total_conta, p_forma_pagamento);
  end if;

  if not exists (select 1 from public.comandas where mesa_id = mesa.id and status = 'aberta') then
    update public.mesas set status = 'livre' where id = mesa.id and status = 'ocupada';
  end if;
end;
$$;

revoke all on function public.ajustes_fechamento_garcom(uuid),
  public.fechar_comanda_garcom(uuid, integer, text, numeric) from public, anon;
grant execute on function public.ajustes_fechamento_garcom(uuid),
  public.fechar_comanda_garcom(uuid, integer, text, numeric) to authenticated;

commit;
