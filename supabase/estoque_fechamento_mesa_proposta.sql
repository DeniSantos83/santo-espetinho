-- Homologação do fechamento convencional de comandas.
begin;
CREATE OR REPLACE FUNCTION public.fechar_comanda_individual(p_comanda_id uuid, p_quantidade_pessoas integer)
 RETURNS comandas
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_mesa_id uuid;
  v_comanda public.comandas%rowtype;
  v_consumo numeric;
  v_acrescimos numeric;
  v_descontos numeric;
  v_final numeric;
begin
  if auth.uid() is null or app_private.perfil_atual() is null then
    raise exception 'Usuário não autorizado a fechar comandas';
  end if;

  if p_quantidade_pessoas is null or p_quantidade_pessoas < 1 or p_quantidade_pessoas > 100 then
    raise exception 'Quantidade de pessoas inválida (1 a 100)';
  end if;

  select mesa_id into v_mesa_id
  from public.comandas where id = p_comanda_id;

  if not found or v_mesa_id is null then
    raise exception 'Comanda ou mesa não encontrada';
  end if;

  perform 1 from public.mesas where id = v_mesa_id or grupo_mesas_id = v_mesa_id
  order by id for update;
  if not found then raise exception 'Mesa não encontrada'; end if;

  select * into v_comanda from public.comandas
  where id = p_comanda_id for update;

  if not found or v_comanda.status <> 'aberta' or v_comanda.mesa_id is distinct from v_mesa_id then
    raise exception 'Comanda não está aberta ou foi modificada';
  end if;

  select coalesce(sum(subtotal),0) into v_consumo
  from public.comanda_itens where comanda_id = p_comanda_id;

  if not exists(select 1 from public.comanda_itens where comanda_id=p_comanda_id) then
    raise exception 'Não é possível fechar uma comanda sem produtos';
  end if;

  select coalesce(sum(valor) filter (where tipo='acrescimo'),0),
         coalesce(sum(valor) filter (where tipo='desconto'),0)
  into v_acrescimos,v_descontos
  from public.comanda_ajustes where comanda_id=p_comanda_id;

  v_final := greatest(v_consumo + v_acrescimos - v_descontos, 0);

  update public.comandas
  set quantidade_pessoas = p_quantidade_pessoas,
      total = v_consumo,
      subtotal_consumo = v_consumo,
      total_acrescimos = v_acrescimos,
      total_descontos = v_descontos,
      total_final = v_final,
      valor_por_pessoa = round(v_final / p_quantidade_pessoas, 2),
      status = 'fechada',
      fechada_em = now()
  where id=p_comanda_id and status='aberta'
  returning * into v_comanda;

  if not found then raise exception 'Não foi possível fechar a comanda'; end if;

  if not exists (select 1 from public.comandas
                 where status='aberta' and mesa_id in (
                   select id from public.mesas where id=v_mesa_id or grupo_mesas_id=v_mesa_id
                 )) then
    update public.mesas set status='livre', mesa_principal_id=null, grupo_mesas_id=null
    where (id=v_mesa_id and mesa_principal_id is null) or grupo_mesas_id=v_mesa_id;
  end if;

  return v_comanda;
end;
$function$;
CREATE OR REPLACE FUNCTION public.cancelar_comanda_individual(p_comanda_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_mesa_id uuid;
  v_comanda public.comandas%rowtype;
  v_mesa_liberada boolean := false;
begin
  if auth.uid() is null or coalesce(app_private.perfil_atual(),'') not in ('admin','gerente') then
    raise exception 'Somente administração e gerência podem cancelar comandas' using errcode='42501';
  end if;

  select mesa_id into v_mesa_id
  from public.comandas where id = p_comanda_id;

  if not found or v_mesa_id is null then
    raise exception 'Comanda não encontrada';
  end if;

  perform 1 from public.mesas where id = v_mesa_id or grupo_mesas_id = v_mesa_id
  order by id for update;
  if not found then raise exception 'Mesa não encontrada'; end if;

  select * into v_comanda from public.comandas
  where id = p_comanda_id for update;

  if not found or v_comanda.status <> 'aberta' or v_comanda.mesa_id is distinct from v_mesa_id then
    raise exception 'Comanda não está aberta ou foi alterada';
  end if;

  if exists(select 1 from public.comanda_itens where comanda_id=p_comanda_id) then
    raise exception 'Remova os produtos antes de cancelar a comanda';
  end if;

  if exists(select 1 from public.comanda_ajustes where comanda_id=p_comanda_id) then
    raise exception 'Remova os ajustes antes de cancelar a comanda';
  end if;

  update public.comandas
  set status='cancelada', fechada_em=now()
  where id=p_comanda_id and status='aberta';

  if not exists (select 1 from public.comandas where status='aberta' and mesa_id in (
    select id from public.mesas where id=v_mesa_id or grupo_mesas_id=v_mesa_id
  )) then
    update public.mesas set status='livre', mesa_principal_id=null, grupo_mesas_id=null
    where (id=v_mesa_id and mesa_principal_id is null) or grupo_mesas_id=v_mesa_id;
    v_mesa_liberada := found;
  end if;

  return jsonb_build_object('mesa_liberada',coalesce(v_mesa_liberada,false),'comanda_id',p_comanda_id);
end;
$function$;
CREATE OR REPLACE FUNCTION public.abrir_comanda_na_mesa(p_cliente text, p_mesa_id uuid, p_observacoes text)
 RETURNS comandas
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_mesa public.mesas%rowtype;
  v_comanda public.comandas%rowtype;
  v_usuario_id uuid;
begin
  if auth.uid() is null or app_private.perfil_atual() is null then
    raise exception 'Usuário não autorizado a abrir comandas';
  end if;

  select * into v_mesa
  from public.mesas
  where id = p_mesa_id and ativa = true
  for update;

  if not found then
    raise exception 'Mesa inexistente ou inativa';
  end if;

  if v_mesa.mesa_principal_id is not null or v_mesa.grupo_mesas_id is not null then
    raise exception 'Mesa agrupada. Use a comanda já aberta na mesa principal';
  end if;

  select id into v_usuario_id
  from public.usuarios
  where auth_id = auth.uid() and ativo = true
  limit 1;

  if v_usuario_id is null then
    raise exception 'Funcionário ativo não encontrado';
  end if;

  insert into public.comandas
    (mesa_id, garcom_id, usuario_id, cliente, observacoes, status)
  values
    (p_mesa_id, v_usuario_id, v_usuario_id, nullif(btrim(p_cliente), ''), nullif(btrim(p_observacoes), ''), 'aberta')
  returning * into v_comanda;

  if v_mesa.status <> 'ocupada' then
    update public.mesas
    set status = 'ocupada'
    where id = p_mesa_id;
  end if;

  return v_comanda;
end;
$function$;
commit;
