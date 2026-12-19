begin;
-- Uma estação por turno. Não há leitura direta das filas pelos clientes.
create table app_private.estacao_pos (
  unica boolean primary key default true check(unica),
  chave uuid not null default gen_random_uuid(),
  expira timestamptz not null default now()+interval '16 hours',
  contato timestamptz, setores text[] not null default '{}'
);
create table app_private.enviados_pos (
  item uuid primary key references public.comanda_itens(id) on delete cascade,
  qtd integer not null
);
create table app_private.cupons_pos (
  id bigint generated always as identity primary key,
  comanda uuid not null, setor text not null, dados jsonb not null,
  estado text not null check(estado in ('fila','processando','windows','falha','manual')),
  criado timestamptz not null default now(), tentativa uuid
);
create index cupons_pos_comanda on app_private.cupons_pos(comanda,id);
create index cupons_pos_fila on app_private.cupons_pos(id) where estado='fila';
revoke all on app_private.estacao_pos,app_private.enviados_pos,app_private.cupons_pos from public,anon,authenticated;

create function app_private.reduzir_enviado() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update app_private.enviados_pos set qtd=new.quantidade where item=new.id and qtd>new.quantidade;
  return new;
end $$;
create trigger reduzir_enviado after update of quantidade on public.comanda_itens
for each row when(new.quantidade<old.quantidade) execute function app_private.reduzir_enviado();

create function public.parear_pos() returns uuid
language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
  if not exists(select from public.usuarios where auth_id=auth.uid() and ativo and perfil in ('admin','gerente'))
    then raise exception 'Apenas a gerência pode conectar a central.'; end if;
  insert into app_private.estacao_pos default values on conflict(unica)
    do update set chave=default,expira=default,contato=null,setores=default returning chave into k;
  return k;
end $$;

-- Reserva exclusiva. Uma resposta perdida nunca causa reimpressão automática.
create function public.central_pos(p_chave uuid,p_setores text[],p_id bigint default null,
  p_tentativa uuid default null,p_ok boolean default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r app_private.cupons_pos%rowtype;
begin
  update app_private.estacao_pos set contato=now(),setores=p_setores
    where chave=p_chave and expira>now() and p_setores <@ array['cozinha','churrasqueira'];
  if not found then raise exception 'Pareamento inválido ou expirado.'; end if;
  if p_id is not null then
    update app_private.cupons_pos set estado=case when p_ok then 'windows' else 'falha' end
      where id=p_id and tentativa=p_tentativa and estado='processando';
    return null;
  end if;
  select t.* into r from app_private.cupons_pos t join public.comandas c on c.id=t.comanda
   where t.estado='fila' and t.setor=any(p_setores) and c.status='aberta'
     and t.criado>now()-interval '5 minutes'
   order by t.id limit 1 for update of t skip locked;
  if not found then return null; end if;
  update app_private.cupons_pos set estado='processando',tentativa=gen_random_uuid()
    where id=r.id returning * into r;
  return r.dados || jsonb_build_object('id',r.id,'tentativa',r.tentativa,'setor',r.setor);
end $$;

-- A prévia e a confirmação usam a mesma leitura. Recusa prévias desatualizadas.
create function public.pedido_pos(p_comanda uuid,p_confirmar jsonb default null,p_reimprimir bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  operador public.usuarios%rowtype;
  conta public.comandas%rowtype;
  ligados text[];
  grupos jsonb;
  grupo jsonb;
  historico jsonb;
  numero text;
begin
  select * into operador from public.usuarios where auth_id=auth.uid() and ativo
    and perfil in ('admin','gerente','garcom');
  if not found then raise exception 'Operador inválido.'; end if;
  select * into conta from public.comandas where id=p_comanda and status='aberta' and mesa_id is not null for update;
  if not found then raise exception 'Comanda indisponível.'; end if;
  select numero_mesa.numero::text into numero from public.mesas numero_mesa where id=conta.mesa_id;
  select setores into ligados from app_private.estacao_pos where expira>now() and contato>now()-interval '15 seconds';
  ligados:=coalesce(ligados,'{}');
  if p_reimprimir is not null then
    if operador.perfil not in ('admin','gerente') then raise exception 'Solicite à gerência.'; end if;
    update app_private.cupons_pos set estado='fila',criado=now(),tentativa=null,
      dados=dados||'{"copia":true}'::jsonb
      where id=p_reimprimir and comanda=p_comanda and setor=any(ligados)
      and (estado in ('falha','windows') or (estado='processando' and criado<now()-interval '1 minute')
        or (estado='fila' and criado<=now()-interval '5 minutes'));
    if not found then raise exception 'Confira a conexão e o estado do pedido antes de reimprimir.'; end if;
  end if;
  if p_confirmar is not null then
    perform 1 from public.comanda_itens where comanda_id=p_comanda order by id for update;
  end if;
  select coalesce(jsonb_agg(g order by g.setor),'[]'::jsonb) into grupos from (
    select p.setor_preparo::text setor, p.setor_preparo::text=any(ligados) online,
      jsonb_agg(jsonb_build_object('id',i.id,'nome',p.nome,'obs',i.observacao,
       'quantidade',i.quantidade-coalesce(e.qtd,0),'total',i.quantidade) order by i.criado_em,i.id) itens
    from public.comanda_itens i join public.produtos p on p.id=i.produto_id
    left join app_private.enviados_pos e on e.item=i.id
    where i.comanda_id=p_comanda and p.setor_preparo in ('churrasqueira','cozinha')
      and i.quantidade>coalesce(e.qtd,0) group by p.setor_preparo
  ) g;
  if p_confirmar is not null then
    if grupos<>p_confirmar or grupos='[]'::jsonb then raise exception 'Pedido ou conexão mudou. Atualize e confira novamente.'; end if;
    for grupo in select value from jsonb_array_elements(grupos) loop
      insert into app_private.cupons_pos(comanda,setor,dados,estado) values
        (p_comanda,grupo->>'setor',jsonb_build_object('mesa',numero,'operador',operador.nome,
        'hora',to_char(now() at time zone 'America/Sao_Paulo','DD/MM HH24:MI'),'itens',grupo->'itens'),
        case when (grupo->>'online')::boolean then 'fila' else 'manual' end);
      insert into app_private.enviados_pos(item,qtd)
        select (value->>'id')::uuid,(value->>'total')::int from jsonb_array_elements(grupo->'itens')
        on conflict(item) do update set qtd=excluded.qtd;
    end loop;
    grupos:='[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(t order by t.id desc),'[]'::jsonb) into historico from (
    select id,setor,dados->>'hora' hora,case when estado='fila' and criado<=now()-interval '5 minutes'
      then 'expirado' else estado end estado from app_private.cupons_pos where comanda=p_comanda
  ) t;
  return jsonb_build_object('grupos',grupos,'historico',historico,'gerencia',operador.perfil in ('admin','gerente'));
end $$;
revoke all on function public.parear_pos(),public.pedido_pos(uuid,jsonb,bigint),public.central_pos(uuid,text[],bigint,uuid,boolean) from public,anon,authenticated;
grant execute on function public.parear_pos(),public.pedido_pos(uuid,jsonb,bigint) to authenticated;
grant execute on function public.central_pos(uuid,text[],bigint,uuid,boolean) to anon;
commit;
