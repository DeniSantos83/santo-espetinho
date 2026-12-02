-- KDS mobile: fila isolada da cobrança e do acesso às comandas.
alter table public.usuarios drop constraint if exists usuarios_perfil_check;
alter table public.usuarios add constraint usuarios_perfil_check check (perfil in ('admin','gerente','garcom','producao'));
alter table public.produtos add column if not exists setor_preparo text not null default 'nenhum';
alter table public.produtos add constraint produtos_setor_preparo_check check (setor_preparo in ('nenhum','cozinha','churrasqueira'));

-- O perfil de produção não deve herdar as permissões amplas do sistema de comandas.
create or replace function app_private.perfil_atual() returns text
language sql stable security definer set search_path = ''
as $$
  select u.perfil from public.usuarios u
  where u.auth_id = (select auth.uid()) and u.ativo is true
    and u.perfil in ('admin','gerente','garcom')
  limit 1
$$;
create policy usuarios_producao_proprio_select on public.usuarios for select to authenticated
using (perfil = 'producao' and auth_id = (select auth.uid()) and ativo = true);

create table if not exists public.kds_pedidos (
  id uuid primary key default gen_random_uuid(),
  comanda_id uuid,
  item_origem_id uuid,
  produto_id uuid,
  setor text not null check (setor in ('cozinha','churrasqueira')),
  produto_nome text not null,
  quantidade integer not null check (quantidade > 0),
  observacao text,
  mesa_nome text not null,
  cliente_nome text,
  status text not null default 'pendente' check (status in ('pendente','entregue','cancelado')),
  criado_em timestamptz not null default now(),
  concluido_em timestamptz,
  cancelado_em timestamptz,
  motivo_cancelamento text,
  responsavel_id uuid
);
create index if not exists kds_fila_idx on public.kds_pedidos(setor,status,criado_em);
create index if not exists kds_comanda_idx on public.kds_pedidos(comanda_id);
alter table public.kds_pedidos enable row level security;
revoke all on public.kds_pedidos from public,anon,authenticated;

-- Apenas funções autorizadas consultam ou atualizam o KDS.
create or replace function public.kds_listar(p_setor text)
returns table (id uuid, setor text, produto_nome text, quantidade integer,
 observacao text, mesa_nome text, cliente_nome text, status text,
 criado_em timestamptz, concluido_em timestamptz, cancelado_em timestamptz,
 motivo_cancelamento text)
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.usuarios where auth_id=auth.uid() and ativo
      and perfil in ('admin','gerente','producao')) then
    raise exception 'Acesso não autorizado';
  end if;
  if p_setor not in ('cozinha','churrasqueira') then raise exception 'Setor inválido'; end if;
  return query select k.id,k.setor,k.produto_nome,k.quantidade,k.observacao,
    k.mesa_nome,k.cliente_nome,k.status,k.criado_em,k.concluido_em,
    k.cancelado_em,k.motivo_cancelamento
    from public.kds_pedidos k where k.setor=p_setor
      and (k.status='pendente' or k.criado_em >= now() - interval '1 day')
    order by case when k.status='pendente' then 0 else 1 end, k.criado_em asc
    limit 300;
end $$;

create or replace function public.kds_atualizar(
  p_pedido_id uuid, p_acao text, p_motivo text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_usuario uuid; v_atual text;
begin
  select id into v_usuario from public.usuarios
    where auth_id=auth.uid() and ativo and perfil in ('admin','gerente','producao') limit 1;
  if v_usuario is null then raise exception 'Acesso não autorizado'; end if;
  if p_acao not in ('entregue','cancelado') then raise exception 'Ação inválida'; end if;
  if p_acao='cancelado' and length(btrim(coalesce(p_motivo,''))) < 5 then
    raise exception 'Informe o motivo do cancelamento (mínimo 5 caracteres)';
  end if;
  select status into v_atual from public.kds_pedidos where id=p_pedido_id for update;
  if not found or v_atual <> 'pendente' then
    raise exception 'Pedido não está mais pendente';
  end if;
  update public.kds_pedidos set status=p_acao,
    concluido_em=case when p_acao='entregue' then now() else null end,
    cancelado_em=case when p_acao='cancelado' then now() else null end,
    motivo_cancelamento=case when p_acao='cancelado' then btrim(p_motivo) else null end,
    responsavel_id=v_usuario where id=p_pedido_id;
end $$;

-- Ao lançar itens, gera um cartão por lançamento; incrementos só produzem a diferença.
create or replace function public.kds_espelhar_item() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_setor text; v_nome text; v_mesa text; v_cliente text; v_diferenca integer;
begin
  if TG_OP = 'DELETE' then
    update public.kds_pedidos set status='cancelado',
      cancelado_em=now(), motivo_cancelamento='Item removido da comanda'
      where item_origem_id=OLD.id and status='pendente';
    return OLD;
  end if;
  if TG_OP='UPDATE' then
    if NEW.quantidade < OLD.quantidade then
      -- O saldo diminuiu; alerta o setor, sem apagar lançamentos já recebidos.
      update public.kds_pedidos set status='cancelado',cancelado_em=now(),
        motivo_cancelamento='Quantidade reduzida na comanda; confirmar novo saldo'
        where item_origem_id=NEW.id and status='pendente';
      v_diferenca := NEW.quantidade;
    elsif NEW.quantidade > OLD.quantidade then
      v_diferenca := NEW.quantidade-OLD.quantidade;
    else return NEW; end if;
  else v_diferenca:=NEW.quantidade; end if;
  select setor_preparo,nome into v_setor,v_nome from public.produtos where id=NEW.produto_id;
  if v_setor not in ('cozinha','churrasqueira') then return NEW; end if;
  select case when c.tipo_venda='avulsa' or c.mesa_id is null then 'Balcão'
              else 'Mesa '||coalesce(m.numero::text,'?') end,
         c.cliente into v_mesa,v_cliente
    from public.comandas c left join public.mesas m on m.id=c.mesa_id where c.id=NEW.comanda_id;
  insert into public.kds_pedidos
    (comanda_id,item_origem_id,produto_id,setor,produto_nome,quantidade,observacao,mesa_nome,cliente_nome)
  values (NEW.comanda_id,NEW.id,NEW.produto_id,v_setor,v_nome,v_diferenca,NEW.observacao,
    coalesce(v_mesa,'Balcão'),v_cliente);
  return NEW;
end $$;
drop trigger if exists trg_kds_espelhar_item on public.comanda_itens;
create trigger trg_kds_espelhar_item
after insert or update of quantidade or delete on public.comanda_itens
for each row execute function public.kds_espelhar_item();

revoke all on function public.kds_listar(text) from public,anon;
revoke all on function public.kds_atualizar(uuid,text,text) from public,anon;
grant execute on function public.kds_listar(text) to authenticated;
grant execute on function public.kds_atualizar(uuid,text,text) to authenticated;
