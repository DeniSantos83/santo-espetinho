begin;
alter table app_private.estacao_pos add column convite uuid, add column validade timestamptz;
-- A troca de estação (inclusive pela versão antiga) invalida o convite pendente.
create function app_private.consumir_convite_pos() returns trigger
language plpgsql set search_path='' as $$
begin
  new.convite:=null;
  new.validade:=null;
  return new;
end $$;
create trigger consumir_convite before update of chave on app_private.estacao_pos
for each row execute function app_private.consumir_convite_pos();

create function public.gerenciar_central_pos(p_acao text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  convite_novo uuid;
  est app_private.estacao_pos%rowtype;
begin
  if not exists(select from public.usuarios where auth_id=auth.uid() and ativo and perfil in ('admin','gerente'))
    then raise exception 'Apenas a gerência pode configurar a central.'; end if;
  if p_acao='revogar' then
    delete from app_private.estacao_pos;
  elsif p_acao='convidar' then
    convite_novo:=gen_random_uuid();
    insert into app_private.estacao_pos(expira,convite,validade)
    values(now(),convite_novo,now()+interval '5 minutes')
    on conflict(unica) do update set convite=excluded.convite,validade=excluded.validade;
  elsif p_acao is distinct from 'status' then raise exception 'Ação inválida.';
  end if;
  select * into est from app_private.estacao_pos;
  return jsonb_build_object('codigo',convite_novo,'autorizada',coalesce(est.expira>now(),false),
    'online',coalesce(est.expira>now() and est.contato>now()-interval '15 seconds',false),
    'setores',est.setores);
end $$;

create function public.ativar_central_pos(p_codigo uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare nova uuid;
begin
  update app_private.estacao_pos set chave=gen_random_uuid(),expira='infinity',contato=null,setores='{}'
    where convite=p_codigo and validade>now() returning chave into nova;
  if not found then raise exception 'Código inválido, usado ou expirado.'; end if;
  return nova;
end $$;

-- A estação autorizada vê apenas os dados operacionais recentes.
create function public.historico_central_pos(p_chave uuid,p_copia bigint default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare est app_private.estacao_pos%rowtype;
begin
  select * into est from app_private.estacao_pos where chave=p_chave and expira='infinity' for update;
  if not found then raise exception 'Central não autorizada.'; end if;
  if p_copia is not null then
    update app_private.cupons_pos t set estado='fila',tentativa=null,criado=now(),
      dados=dados||'{"copia":true}'::jsonb
    where t.id=p_copia and setor=any(est.setores) and est.contato>now()-interval '15 seconds'
      and t.criado>now()-interval '24 hours'
      and exists(select from public.comandas c where c.id=t.comanda and c.status='aberta')
      and (estado in ('windows','falha') or (estado='processando' and criado<now()-interval '1 minute')
        or (estado='fila' and criado<=now()-interval '5 minutes'));
    if not found then raise exception 'Verifique a comanda, a conexão e a fila.'; end if;
  end if;
  return (select coalesce(jsonb_agg(r order by r.criado desc),'[]'::jsonb) from (
    select t.id,t.setor,t.criado,t.dados->>'mesa' mesa,c.status='aberta' aberta,
      case when estado='fila' and criado<=now()-interval '5 minutes' then 'expirado' else estado end estado
    from app_private.cupons_pos t join public.comandas c on c.id=t.comanda
    where t.criado>now()-interval '24 hours' order by criado desc limit 50
  ) r);
end $$;

revoke all on function public.gerenciar_central_pos(text),public.ativar_central_pos(uuid),
 public.historico_central_pos(uuid,bigint) from public,anon,authenticated;
grant execute on function public.gerenciar_central_pos(text) to authenticated;
grant execute on function public.ativar_central_pos(uuid),public.historico_central_pos(uuid,bigint) to anon;
commit;
