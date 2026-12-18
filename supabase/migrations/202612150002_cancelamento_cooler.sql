begin;

-- As tentativas de cobrança não são legíveis diretamente pelo cliente.
create function app_private.cobranca_impede_cancelamento(p_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(app_private.perfil_atual() in ('admin','gerente'),false) and (
    exists(select from public.pagamentos where comanda_id=p_id)
    or exists(select from public.infinitepay_tentativas where comanda_id=p_id
      and status in ('pendente','revisao','pago'))
  );
$$;
revoke all on function app_private.cobranca_impede_cancelamento(uuid) from public,anon;
grant execute on function app_private.cobranca_impede_cancelamento(uuid) to authenticated;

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
  if auth.uid() is null or coalesce(app_private.perfil_atual()::text,'') not in ('admin','gerente') then
    raise exception 'Somente administração e gerência podem cancelar comandas' using errcode='42501';
  end if;

  select mesa_id into v_mesa_id
  from public.comandas where id = p_comanda_id;

  if not found or v_mesa_id is null then
    raise exception 'Comanda não encontrada';
  end if;

  perform 1 from public.mesas where id = v_mesa_id for update;
  if not found then raise exception 'Mesa não encontrada'; end if;

  select * into v_comanda from public.comandas
  where id = p_comanda_id for update;

  if not found or v_comanda.status <> 'aberta' or v_comanda.mesa_id is distinct from v_mesa_id then
    raise exception 'Comanda não está aberta ou foi alterada';
  end if;

  -- Preserva os lançamentos e as reposições já feitas no registro da devolução.
  perform 1 from public.comanda_itens where comanda_id=p_comanda_id for update;
  if exists (
    select from public.comanda_itens where comanda_id=p_comanda_id and (
      subtotal is distinct from 0 or quantidade is distinct from 1
      or cooler #> '{retornos,0,0}' is distinct from '6'::jsonb
      or cooler #> '{retornos,1,0}' is distinct from '2'::jsonb
      or cooler #> '{retornos,2,0}' is distinct from '2'::jsonb
    )
  ) then
    raise exception 'Há produtos ou coolers com consumo. Confira a comanda.';
  end if;

  if app_private.cobranca_impede_cancelamento(p_comanda_id) then
    raise exception 'Há pagamento ou cobrança vinculada. Confira antes de cancelar.';
  end if;

  if exists(select 1 from public.comanda_ajustes where comanda_id=p_comanda_id) then
    raise exception 'Remova os ajustes antes de cancelar a comanda';
  end if;

  update public.comandas
  set status='cancelada', fechada_em=now()
  where id=p_comanda_id and status='aberta';

  if not exists (select 1 from public.comandas where mesa_id=v_mesa_id and status='aberta') then
    update public.mesas set status='livre'
    where id=v_mesa_id and mesa_principal_id is null and grupo_mesas_id is null
    returning true into v_mesa_liberada;
  end if;

  return jsonb_build_object('mesa_liberada',coalesce(v_mesa_liberada,false),'comanda_id',p_comanda_id);
end;
$function$;
commit;
