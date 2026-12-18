begin;

-- Ordem fixa: cerveja, água e refrigerante. O pacote não tem saldo próprio.
alter table public.produtos add column cooler_ids uuid[],
  add constraint cooler_componentes_validos check (cooler_ids is null or (
    estoque_disponivel is null and cardinality(cooler_ids)=3
    and array_ndims(cooler_ids)=1 and array_lower(cooler_ids,1)=1
    and array_position(cooler_ids,null) is null and not id=any(cooler_ids)
    and cooler_ids[1]<>cooler_ids[2] and cooler_ids[1]<>cooler_ids[3]
    and cooler_ids[2]<>cooler_ids[3]));

alter table public.comanda_itens add column cooler jsonb;

create function public.processar_cooler() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pacote public.produtos%rowtype;
  bebida public.produtos%rowtype;
  quantidades constant int[] := array[6,2,2];
  linha jsonb;
  detalhe jsonb;
  devolvidas int;
  aptas int;
  saldo int;
  soma numeric := 0;
  completo boolean := true;
begin
  if tg_op='INSERT' then
    select * into pacote from public.produtos where id=new.produto_id;
    new.cooler := null;
    if pacote.cooler_ids is null then return new; end if;
    if not pacote.ativo or not pacote.disponivel or pacote.preco is null then
      raise exception 'Cooler indisponível.';
    end if;
  elsif old.cooler is null then
    if tg_op='DELETE' then return old; end if;
    if new.cooler is not null or (new.produto_id is distinct from old.produto_id
      and exists(select from public.produtos where id=new.produto_id and cooler_ids is not null))
      then raise exception 'Lance o cooler separadamente.'; end if;
    return new;
  end if;

  -- Exclusão estorna um lançamento indevido, sem devoluções já contabilizadas.
  if tg_op='DELETE' and old.cooler->'retornos'<>'[[0,0],[0,0],[0,0]]'::jsonb then
    raise exception 'Cooler com devolução registrada. Confira o consumo no fechamento.';
  end if;
  if tg_op <> 'DELETE' and new.quantidade is distinct from 1 then
    raise exception 'Lance um cooler por vez.';
  end if;
  if tg_op='UPDATE' then
    if new.produto_id is distinct from old.produto_id or
       (new.cooler - 'retornos') is distinct from (old.cooler - 'retornos') then
      raise exception 'Composição do cooler inválida.';
    end if;
    if new.cooler = old.cooler then
      new.preco_unitario := old.preco_unitario;
      new.subtotal := old.preco_unitario;
      return new;
    end if;
    if new.comanda_id is distinct from old.comanda_id or
       jsonb_typeof(new.cooler->'retornos') is distinct from 'array' or
       jsonb_array_length(new.cooler->'retornos') <> 3 then
      raise exception 'Devolução inválida.';
    end if;
  end if;

  perform 1 from public.comandas where id=case when tg_op='DELETE' then old.comanda_id else new.comanda_id end
    and status='aberta' for update;
  if not found then raise exception 'A comanda precisa estar aberta.'; end if;
  if tg_op='UPDATE' and exists(select from public.infinitepay_tentativas
    where comanda_id=new.comanda_id and (status='revisao' or
    (status='pendente' and (link_url is not null or criado_em>now()-interval '30 minutes'))))
    then raise exception 'Confira a cobrança InfinitePay em andamento.'; end if;

  if tg_op='INSERT' then
    new.cooler := jsonb_build_object('preco',pacote.preco,'itens','[]'::jsonb,
      'retornos','[[0,0],[0,0],[0,0]]'::jsonb);
    new.preco_unitario := pacote.preco;
  end if;
  for i in 1..3 loop
    if tg_op='INSERT' then
      select * into bebida from public.produtos where id=pacote.cooler_ids[i]
        and ativo and disponivel and cooler_ids is null and preco>=0 for update;
      if not found then raise exception 'Bebida indisponível no cooler.'; end if;
      new.cooler := jsonb_insert(new.cooler,'{itens,-1}',jsonb_build_object(
        'id',bebida.id,'nome',bebida.nome,'preco',bebida.preco,'qtd',quantidades[i]),true);
      saldo := -quantidades[i];
    else
      detalhe := old.cooler->'itens'->(i-1);
      bebida.id := (detalhe->>'id')::uuid;
      saldo := -(old.cooler->'retornos'->(i-1)->>1)::int;
      if tg_op='DELETE' then
        saldo := saldo + quantidades[i];
      else
        linha := new.cooler->'retornos'->(i-1);
        if jsonb_typeof(linha) <> 'array' then raise exception 'Devolução inválida.'; end if;
        if jsonb_array_length(linha) <> 2 or (linha->0)::text !~ '^[0-6]$'
           or (linha->1)::text !~ '^[0-6]$' then
          raise exception 'Devolução inválida.';
        end if;
        devolvidas := (linha->>0)::int;
        aptas := (linha->>1)::int;
        if devolvidas>quantidades[i] or aptas>devolvidas then raise exception 'Devolução inválida.'; end if;
        saldo := saldo + aptas;
        completo := completo and devolvidas=0;
        soma := soma + (quantidades[i]-devolvidas)*(detalhe->>'preco')::numeric;
      end if;
    end if;
    if saldo<>0 then
      update public.produtos set estoque_disponivel=estoque_disponivel+saldo
        where id=bebida.id and estoque_disponivel+saldo>=0;
      if not found then raise exception 'Estoque insuficiente ou sem controle para bebida do cooler.'; end if;
    end if;
  end loop;
  if tg_op='DELETE' then return old; end if;
  if tg_op='UPDATE' then
    new.preco_unitario := (old.cooler->>'preco')::numeric;
    if not completo then new.preco_unitario := least(new.preco_unitario,round(soma,2)); end if;
    -- O gatilho de subtotal não dispara em UPDATE apenas de cooler.
    new.subtotal := new.preco_unitario;
  end if;
  return new;
end;
$$;
revoke all on function public.processar_cooler() from public,anon,authenticated;
create trigger a_cooler before insert or update or delete on public.comanda_itens
for each row execute function public.processar_cooler();
commit;
