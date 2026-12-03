-- Pré-requisitos: secrets INFINITEPAY_HANDLE, INFINITEPAY_API_KEY (opcional)
-- Checkout mantém cobrança pendente fora do faturamento até confirmação no provedor.
create table if not exists public.infinitepay_tentativas (
 id uuid primary key default gen_random_uuid(),
 comanda_id uuid references public.comandas(id),
 tipo text not null check (tipo in ('comanda','avulsa')),
 meio text not null check (meio in ('checkout','tap')),
 itens jsonb not null default '[]'::jsonb,
 valor_centavos integer not null check (valor_centavos >= 100),
 quantidade_pessoas integer not null default 1 check (quantidade_pessoas between 1 and 100),
 status text not null default 'pendente' check (status in ('pendente','pago','revisao')),
 link_url text,
 transacao_nsu text,
 invoice_slug text,
 forma_confirmada text,
 criado_por uuid references public.usuarios(id),
 criado_em timestamptz not null default now(),
 confirmado_em timestamptz,
 erro_revisao text
);
create index if not exists infinitepay_tentativas_comanda_idx
 on public.infinitepay_tentativas(comanda_id,criado_em desc);
create unique index if not exists infinitepay_tentativas_nsu_idx
 on public.infinitepay_tentativas(transacao_nsu) where transacao_nsu is not null;
alter table public.infinitepay_tentativas enable row level security;
revoke all on public.infinitepay_tentativas from public,anon,authenticated;

create or replace function public.infinitepay_preparar(
 p_tipo text,p_meio text,p_comanda_id uuid default null,
 p_itens jsonb default '[]'::jsonb,p_quantidade_pessoas integer default 1)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_usuario uuid;v_total numeric:=0;v_comanda public.comandas%rowtype;
 v_item jsonb;v_produto public.produtos%rowtype;v_qtd integer;
 v_itens jsonb:='[]'::jsonb;v_id uuid;v_preexistente public.infinitepay_tentativas%rowtype;
begin
 select id into v_usuario from public.usuarios
 where auth_id=auth.uid() and ativo and perfil in ('admin','gerente') limit 1;
 if v_usuario is null then raise exception 'Não autorizado';end if;
 if p_tipo not in ('comanda','avulsa') or p_meio not in ('checkout','tap') then
  raise exception 'Tipo ou meio inválido';
 end if;
 if p_quantidade_pessoas not between 1 and 100 then raise exception 'Divisão inválida';end if;
 if p_tipo='comanda' then
  select * into v_comanda from public.comandas where id=p_comanda_id for update;
  if not found or v_comanda.status<>'aberta' or v_comanda.mesa_id is null then
   raise exception 'Comanda não está aberta';
  end if;
  select coalesce(sum(subtotal),0) into v_total from public.comanda_itens where comanda_id=p_comanda_id;
  if v_total<=0 then raise exception 'Comanda sem consumo';end if;
  v_total:= greatest(v_total+
    coalesce((select sum(valor) from public.comanda_ajustes where comanda_id=p_comanda_id and tipo='acrescimo'),0)-
    coalesce((select sum(valor) from public.comanda_ajustes where comanda_id=p_comanda_id and tipo='desconto'),0),0);
  v_itens:=jsonb_build_array(jsonb_build_object('description','Comanda '||coalesce(v_comanda.cliente,'Mesa'),'quantity',1,'price',round(v_total*100)::integer));
 else
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 100 then
   raise exception 'Informe de 1 a 100 itens';
  end if;
  for v_item in select value from jsonb_array_elements(p_itens) loop
   if coalesce(v_item->>'produto_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(v_item->>'quantidade','') !~ '^[0-9]+$' then raise exception 'Item inválido';end if;
   v_qtd:=(v_item->>'quantidade')::integer;
   if v_qtd not between 1 and 99 then raise exception 'Quantidade inválida';end if;
   select * into v_produto from public.produtos
    where id=(v_item->>'produto_id')::uuid and ativo and disponivel;
   if not found then raise exception 'Produto indisponível';end if;
   v_total:=v_total+round(v_produto.preco*v_qtd,2);
   v_itens:=v_itens||jsonb_build_array(jsonb_build_object(
    'produto_id',v_produto.id,'description',v_produto.nome,
    'quantity',v_qtd,'price',round(v_produto.preco*100)::integer));
  end loop;
 end if;
 if round(v_total*100)::integer < 100 then raise exception 'Valor mínimo R$ 1,00';end if;
 -- Reaproveita tentativa idêntica; impede criar links repetidos para a mesma conta.
 select * into v_preexistente from public.infinitepay_tentativas
 where status='pendente' and tipo=p_tipo and meio=p_meio
 and comanda_id is not distinct from p_comanda_id
 and criado_por=v_usuario and valor_centavos=round(v_total*100)::integer
 and itens=v_itens and criado_em>now()-interval '30 minutes'
 order by criado_em desc limit 1 for update;
 if found then v_id:=v_preexistente.id;
 else
  insert into public.infinitepay_tentativas
    (tipo,meio,comanda_id,itens,valor_centavos,quantidade_pessoas,criado_por)
  values (p_tipo,p_meio,case when p_tipo='comanda' then p_comanda_id else null end,
    v_itens,round(v_total*100)::integer,p_quantidade_pessoas,v_usuario)
  returning id into v_id;
 end if;
 return jsonb_build_object('id',v_id,'valor_centavos',round(v_total*100)::integer,
  'itens',v_itens,'link_url',v_preexistente.link_url);
end $$;
revoke all on function public.infinitepay_preparar(text,text,uuid,jsonb,integer) from public,anon;
grant execute on function public.infinitepay_preparar(text,text,uuid,jsonb,integer) to authenticated;

-- Este RPC lê apenas tentativas próprias de usuários de caixa.
create or replace function public.infinitepay_situacao(p_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v public.infinitepay_tentativas%rowtype;
begin
 select t.* into v from public.infinitepay_tentativas t
 join public.usuarios u on u.id=t.criado_por
 where t.id=p_id and u.auth_id=auth.uid() and u.ativo
 and u.perfil in ('admin','gerente');
 if not found then raise exception 'Tentativa não encontrada';end if;
 return jsonb_build_object('id',v.id,'status',v.status,
   'link_url',v.link_url,'erro_revisao',v.erro_revisao);
end $$;
revoke all on function public.infinitepay_situacao(uuid) from public,anon;
grant execute on function public.infinitepay_situacao(uuid) to authenticated;

-- Somente o backend (service_role) consegue confirmar uma cobrança já verificada.
create or replace function public.infinitepay_confirmar(
 p_id uuid,p_transacao_nsu text,p_invoice_slug text,p_forma text,p_valor_centavos integer)
returns text language plpgsql security definer set search_path = ''
as $$
declare
 t public.infinitepay_tentativas%rowtype;
 c public.comandas%rowtype;
 v_consumo numeric;v_acrescimos numeric;v_descontos numeric;v_total numeric;
 v_mesa uuid; v_nova uuid; v_item jsonb;
begin
 if auth.role()<>'service_role' then raise exception 'Acesso restrito';end if;
 select * into t from public.infinitepay_tentativas where id=p_id for update;
 if not found then raise exception 'Tentativa não encontrada';end if;
 if t.status in ('pago','revisao') then return t.status;end if;
 if p_valor_centavos is distinct from t.valor_centavos then raise exception 'Valor divergente';end if;
 if p_transacao_nsu is null or length(p_transacao_nsu)<4 then raise exception 'Identificador inválido';end if;
 update public.infinitepay_tentativas set transacao_nsu=p_transacao_nsu,
  invoice_slug=p_invoice_slug,forma_confirmada=p_forma,confirmado_em=now()
 where id=p_id;
 begin
  if t.tipo='comanda' then
   select * into c from public.comandas where id=t.comanda_id for update;
   if not found or c.status<>'aberta' then raise exception 'Comanda não está aberta';end if;
   select coalesce(sum(subtotal),0) into v_consumo from public.comanda_itens where comanda_id=c.id;
   select coalesce(sum(valor) filter(where tipo='acrescimo'),0),
          coalesce(sum(valor) filter(where tipo='desconto'),0)
   into v_acrescimos,v_descontos from public.comanda_ajustes where comanda_id=c.id;
   v_total:=greatest(v_consumo+v_acrescimos-v_descontos,0);
   if round(v_total*100)::integer<>t.valor_centavos then
    raise exception 'Comanda foi alterada após criação da cobrança';
   end if;
   update public.comandas set total=v_consumo,subtotal_consumo=v_consumo,
    total_acrescimos=v_acrescimos,total_descontos=v_descontos,total_final=v_total,
    quantidade_pessoas=t.quantidade_pessoas,valor_por_pessoa=round(v_total/t.quantidade_pessoas,2),
    status='fechada',fechada_em=now(),forma_pagamento=case when p_forma='pix' then 'pix' else 'credito' end
   where id=c.id;
   v_nova:=c.id;v_mesa:=c.mesa_id;
   if not exists(select 1 from public.comandas where mesa_id=v_mesa and status='aberta') then
    update public.mesas set status='livre' where id=v_mesa
      and mesa_principal_id is null and grupo_mesas_id is null;
   end if;
  else
   insert into public.comandas (mesa_id,usuario_id,garcom_id,tipo_venda,status,forma_pagamento)
   values(null,t.criado_por,t.criado_por,'avulsa','aberta',
     case when p_forma='pix' then 'pix' else 'credito' end)
   returning id into v_nova;
   for v_item in select value from jsonb_array_elements(t.itens) loop
    insert into public.comanda_itens(comanda_id,produto_id,quantidade,preco_unitario,garcom_id)
    values(v_nova,(v_item->>'produto_id')::uuid,
      (v_item->>'quantity')::integer,(v_item->>'price')::numeric/100,t.criado_por);
   end loop;
   select coalesce(sum(subtotal),0) into v_total from public.comanda_itens where comanda_id=v_nova;
   if round(v_total*100)::integer<>t.valor_centavos then
    raise exception 'Valor dos itens divergiu';
   end if;
   update public.comandas set total=v_total,subtotal=v_total,subtotal_consumo=v_total,
    total_final=v_total,quantidade_pessoas=1,valor_por_pessoa=v_total,status='fechada',
    fechada_em=now() where id=v_nova;
  end if;
  insert into public.pagamentos(comanda_id,valor,forma_pagamento)
   values(v_nova,t.valor_centavos::numeric/100,
    case when p_forma='pix' then 'pix' else 'credito' end);
  update public.infinitepay_tentativas set status='pago',comanda_id=v_nova where id=p_id;
 exception when others then
  update public.infinitepay_tentativas set status='revisao',erro_revisao=SQLERRM where id=p_id;
 end;
 return (select status from public.infinitepay_tentativas where id=p_id);
end $$;
revoke all on function public.infinitepay_confirmar(uuid,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.infinitepay_confirmar(uuid,text,text,text,integer) to service_role;

create or replace function public.infinitepay_salvar_link(p_id uuid,p_url text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
 if auth.role()<>'service_role' then raise exception 'Acesso restrito';end if;
 update public.infinitepay_tentativas set link_url=p_url where id=p_id
  and status='pendente' and (link_url is null or link_url=p_url);
 if not found then raise exception 'Não foi possível salvar link';end if;
end $$;
revoke all on function public.infinitepay_salvar_link(uuid,text) from public,anon,authenticated;
grant execute on function public.infinitepay_salvar_link(uuid,text) to service_role;
