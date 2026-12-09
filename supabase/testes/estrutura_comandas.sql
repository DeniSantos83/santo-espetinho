-- Estrutura de homologação derivada do catálogo PostgreSQL em 09/12/2026.
-- Inclui apenas as dependências dos fluxos convencionais de estoque e comandas.
-- Usuários, produtos, pedidos e pagamentos de teste são sintéticos.
select 'create role anon' where not exists (select 1 from pg_roles where rolname='anon') \gexec
select 'create role authenticated' where not exists (select 1 from pg_roles where rolname='authenticated') \gexec
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create schema app_private;
grant usage on schema auth, app_private to authenticated;
create table public.usuarios (id uuid primary key, auth_id uuid unique, nome text, ativo boolean, perfil text);
create table public.categorias (id uuid primary key, nome text, ativa boolean);
create table public.comanda_ajustes (
  id uuid default gen_random_uuid() not null,
  comanda_id uuid not null,
  tipo text not null,
  descricao text not null,
  valor numeric(10,2) not null,
  criado_em timestamp with time zone default now()
);
create table public.comanda_itens (
  id uuid default gen_random_uuid() not null,
  comanda_id uuid,
  produto_id uuid,
  garcom_id uuid,
  quantidade integer default 1 not null,
  preco_unitario numeric(10,2) default 0 not null,
  observacao text,
  status text default 'solicitado'::text not null,
  criado_em timestamp with time zone default now(),
  subtotal numeric(10,2) default 0
);
create table public.comandas (
  id uuid default gen_random_uuid() not null,
  mesa_id uuid,
  garcom_id uuid,
  status text default 'aberta'::text not null,
  aberta_em timestamp with time zone default now(),
  fechada_em timestamp with time zone,
  subtotal numeric(10,2) default 0 not null,
  desconto numeric(10,2) default 0 not null,
  taxa_servico numeric(10,2) default 0 not null,
  total numeric(10,2) default 0 not null,
  forma_pagamento text,
  usuario_id uuid,
  cliente text,
  observacoes text,
  subtotal_consumo numeric(10,2) default 0,
  total_acrescimos numeric(10,2) default 0,
  total_descontos numeric(10,2) default 0,
  total_final numeric(10,2) default 0,
  quantidade_pessoas integer default 1,
  valor_por_pessoa numeric(10,2) default 0,
  comanda_principal_id uuid,
  transferida_de_mesa_id uuid,
  tipo_venda text default 'mesa'::text not null,
  modalidade_venda text
);
create table public.mesas (
  id uuid default gen_random_uuid() not null,
  numero integer not null,
  nome text,
  status text default 'livre'::text not null,
  ativa boolean default true not null,
  criada_em timestamp with time zone default now(),
  mesa_principal_id uuid,
  grupo_mesas_id uuid
);
create table public.pagamentos (
  id uuid default gen_random_uuid() not null,
  comanda_id uuid,
  valor numeric(10,2) not null,
  forma_pagamento text not null,
  criado_em timestamp with time zone default now()
);
create table public.produtos (
  id uuid default gen_random_uuid() not null,
  nome text not null,
  categoria_id uuid,
  preco numeric(10,2) default 0 not null,
  descricao text,
  ativo boolean default true not null,
  criado_em timestamp with time zone default now(),
  disponivel boolean default true not null,
  setor_preparo text default 'nenhum'::text not null,
  escolher_ponto boolean,
  escolher_acompanhamento boolean,
  porcao_extra boolean default false not null,
  estoque_disponivel integer,
  estoque_minimo integer default 5 not null
);
set search_path=public;
alter table public.comanda_ajustes add constraint comanda_ajustes_pkey PRIMARY KEY (id);
alter table public.comanda_itens add constraint comanda_itens_pkey PRIMARY KEY (id);
alter table public.comandas add constraint comandas_pkey PRIMARY KEY (id);
alter table public.mesas add constraint mesas_pkey PRIMARY KEY (id);
alter table public.pagamentos add constraint pagamentos_pkey PRIMARY KEY (id);
alter table public.produtos add constraint produtos_pkey PRIMARY KEY (id);
alter table public.comanda_ajustes add constraint comanda_ajustes_comanda_id_fkey FOREIGN KEY (comanda_id) REFERENCES comandas(id) ON DELETE CASCADE;
alter table public.comanda_ajustes add constraint comanda_ajustes_descricao_check CHECK ((char_length(TRIM(BOTH FROM descricao)) > 0));
alter table public.comanda_ajustes add constraint comanda_ajustes_tipo_check CHECK ((tipo = ANY (ARRAY['acrescimo'::text, 'desconto'::text])));
alter table public.comanda_ajustes add constraint comanda_ajustes_valor_check CHECK ((valor > (0)::numeric));
alter table public.comanda_itens add constraint comanda_itens_comanda_id_fkey FOREIGN KEY (comanda_id) REFERENCES comandas(id) ON DELETE CASCADE;
alter table public.comanda_itens add constraint comanda_itens_garcom_id_fkey FOREIGN KEY (garcom_id) REFERENCES usuarios(id);
alter table public.comanda_itens add constraint comanda_itens_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES produtos(id);
alter table public.comanda_itens add constraint comanda_itens_quantidade_check CHECK ((quantidade > 0));
alter table public.comandas add constraint comandas_comanda_principal_id_fkey FOREIGN KEY (comanda_principal_id) REFERENCES comandas(id);
alter table public.comandas add constraint comandas_garcom_id_fkey FOREIGN KEY (garcom_id) REFERENCES usuarios(id);
alter table public.comandas add constraint comandas_mesa_id_fkey FOREIGN KEY (mesa_id) REFERENCES mesas(id);
alter table public.comandas add constraint comandas_modalidade_venda_check CHECK ((modalidade_venda = ANY (ARRAY['deposito'::text, 'espetaria'::text, 'indefinido'::text])));
alter table public.comandas add constraint comandas_status_check CHECK ((status = ANY (ARRAY['aberta'::text, 'fechada'::text, 'cancelada'::text])));
alter table public.comandas add constraint comandas_tipo_venda_check CHECK ((tipo_venda = ANY (ARRAY['mesa'::text, 'avulsa'::text])));
alter table public.comandas add constraint comandas_transferida_de_mesa_id_fkey FOREIGN KEY (transferida_de_mesa_id) REFERENCES mesas(id);
alter table public.comandas add constraint comandas_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES usuarios(id);
alter table public.mesas add constraint mesas_mesa_principal_id_fkey FOREIGN KEY (mesa_principal_id) REFERENCES mesas(id);
alter table public.mesas add constraint mesas_numero_key UNIQUE (numero);
alter table public.mesas add constraint mesas_numero_positivo CHECK ((numero > 0));
alter table public.mesas add constraint mesas_status_check CHECK ((status = ANY (ARRAY['livre'::text, 'ocupada'::text])));
alter table public.pagamentos add constraint pagamentos_comanda_id_fkey FOREIGN KEY (comanda_id) REFERENCES comandas(id) ON DELETE CASCADE;
alter table public.produtos add constraint estoque_categorias_permitidas CHECK (((estoque_disponivel IS NULL) OR ((categoria_id IS NOT NULL) AND (categoria_id = ANY (ARRAY['5e5a2f29-bcf2-4174-be73-8ae83a742fec'::uuid, '6f19169c-3f71-4284-acbf-46515d28f3f0'::uuid, '0fecd1e1-4340-4417-873a-de8aaade05c2'::uuid])))));
alter table public.produtos add constraint produtos_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES categorias(id);
alter table public.produtos add constraint produtos_estoque_disponivel_check CHECK ((estoque_disponivel >= 0));
alter table public.produtos add constraint produtos_estoque_minimo_check CHECK ((estoque_minimo >= 0));
alter table public.produtos add constraint produtos_setor_preparo_check CHECK ((setor_preparo = ANY (ARRAY['nenhum'::text, 'cozinha'::text, 'churrasqueira'::text])));
create table public.kds_pedidos (
  id uuid primary key default gen_random_uuid(), comanda_id uuid, item_origem_id uuid,
  produto_id uuid, setor text, produto_nome text, quantidade integer, observacao text,
  mesa_nome text, cliente_nome text, status text default 'pendente', cancelado_em timestamptz,
  motivo_cancelamento text
);
alter table public.kds_pedidos enable row level security;
revoke all on public.kds_pedidos from public,anon,authenticated;
CREATE OR REPLACE FUNCTION app_private.debitar_estoque_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare delta integer; saldo integer; begin if tg_op = 'UPDATE' then if new.produto_id is distinct from old.produto_id then raise exception 'Não é permitido alterar o produto de um item'; end if; delta := new.quantidade - old.quantidade; else delta := new.quantidade; end if; if delta <= 0 then return new; end if; select estoque_disponivel into saldo from public.produtos where id = new.produto_id for update; if saldo is null then return new; end if; if saldo < delta then raise exception 'Estoque insuficiente: % unidade(s) disponível(is)', saldo; end if; update public.produtos set estoque_disponivel = estoque_disponivel - delta where id = new.produto_id; return new; end; $function$;
CREATE OR REPLACE FUNCTION app_private.perfil_atual()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select u.perfil from public.usuarios u
  where u.auth_id = (select auth.uid()) and u.ativo is true
    and u.perfil in ('admin','gerente','garcom')
  limit 1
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
  if auth.uid() is null or app_private.perfil_atual() not in ('admin','gerente') then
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

  if exists(select 1 from public.comanda_itens where comanda_id=p_comanda_id) then
    raise exception 'Remova os produtos antes de cancelar a comanda';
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
CREATE OR REPLACE FUNCTION public.definir_disponibilidade_produto(p_id uuid, p_disponivel boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare perfil text;
begin
  perfil := app_private.perfil_atual();
  if perfil not in ('admin','gerente') then
    raise exception 'Permissão negada' using errcode='42501';
  end if;
  if p_id is null or p_disponivel is null then
    raise exception 'Parâmetros inválidos';
  end if;
  update public.produtos set disponivel=p_disponivel where id=p_id;
  return found;
end $function$;
CREATE OR REPLACE FUNCTION public.registrar_venda_avulsa(p_itens jsonb, p_forma_pagamento text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION public.atualizar_total_comanda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  id_comanda uuid;
begin
  id_comanda := coalesce(new.comanda_id, old.comanda_id);

  update public.comandas
  set total = coalesce(
    (
      select sum(subtotal)
      from public.comanda_itens
      where comanda_id = id_comanda
    ),
    0
  )
  where id = id_comanda;

  return coalesce(new, old);
end;
$function$;
CREATE OR REPLACE FUNCTION public.calcular_subtotal_comanda_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  new.subtotal :=
    coalesce(new.quantidade, 0) *
    coalesce(new.preco_unitario, 0);

  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.kds_espelhar_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION public.trigger_recalcular_ajustes_comanda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  id_comanda uuid;
begin
  id_comanda := coalesce(new.comanda_id, old.comanda_id);

  perform public.recalcular_valores_comanda(id_comanda);

  return coalesce(new, old);
end;
$function$;
CREATE OR REPLACE FUNCTION public.validar_disponibilidade_lancamento()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE valido boolean;
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.produto_id IS DISTINCT FROM OLD.produto_id
     OR NEW.quantidade > OLD.quantidade THEN
    SELECT (p.ativo AND p.disponivel AND c.ativa) INTO valido
    FROM public.produtos p
    JOIN public.categorias c ON c.id=p.categoria_id
    WHERE p.id=NEW.produto_id;
    IF COALESCE(valido,false)=false THEN
      RAISE EXCEPTION 'Produto indisponível para novos lançamentos'
      USING ERRCODE='P0001';
    END IF;
  END IF;
  RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION app_private.classificar_venda_fechada()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare d boolean; o boolean; u boolean;
begin
 if old.modalidade_venda is not null then new.modalidade_venda := old.modalidade_venda; return new; end if;
 new.modalidade_venda := null;
 if new.status='fechada' and old.status is distinct from 'fechada' then
 select bool_or(p.categoria_id='0fecd1e1-4340-4417-873a-de8aaade05c2'), bool_or(p.categoria_id<>'0fecd1e1-4340-4417-873a-de8aaade05c2'), bool_or(p.categoria_id is null) into d,o,u from public.comanda_itens i left join public.produtos p on p.id=i.produto_id where i.comanda_id=new.id;
 new.modalidade_venda := case when u or d is null or (d and o) then 'indefinido' when d then 'deposito' else 'espetaria' end;
 end if;
 return new;
end; $function$;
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

  perform 1 from public.mesas where id = v_mesa_id for update;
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
                 where mesa_id=v_mesa_id and status='aberta') then
    update public.mesas set status='livre'
    where id=v_mesa_id and mesa_principal_id is null and grupo_mesas_id is null;
  end if;

  return v_comanda;
end;
$function$;
CREATE OR REPLACE FUNCTION public.recalcular_valores_comanda(id_comanda uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  valor_consumo numeric(10,2);
  valor_acrescimos numeric(10,2);
  valor_descontos numeric(10,2);
  valor_final_calculado numeric(10,2);
  pessoas integer;
begin
  select coalesce(sum(subtotal), 0)
  into valor_consumo
  from public.comanda_itens
  where comanda_id = id_comanda;

  select coalesce(
    sum(valor) filter (where tipo = 'acrescimo'),
    0
  )
  into valor_acrescimos
  from public.comanda_ajustes
  where comanda_id = id_comanda;

  select coalesce(
    sum(valor) filter (where tipo = 'desconto'),
    0
  )
  into valor_descontos
  from public.comanda_ajustes
  where comanda_id = id_comanda;

  valor_final_calculado :=
    greatest(
      valor_consumo + valor_acrescimos - valor_descontos,
      0
    );

  select greatest(coalesce(quantidade_pessoas, 1), 1)
  into pessoas
  from public.comandas
  where id = id_comanda;

  update public.comandas
  set
    total = valor_consumo,
    subtotal_consumo = valor_consumo,
    total_acrescimos = valor_acrescimos,
    total_descontos = valor_descontos,
    total_final = valor_final_calculado,
    valor_por_pessoa = round(
      valor_final_calculado / pessoas,
      2
    )
  where id = id_comanda;
end;
$function$;
CREATE OR REPLACE FUNCTION public.trigger_recalcular_divisao_comanda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.quantidade_pessoas is distinct from old.quantidade_pessoas then
    perform public.recalcular_valores_comanda(new.id);
  end if;

  return new;
end;
$function$;
CREATE TRIGGER trigger_recalcular_ajustes_comanda AFTER INSERT OR DELETE OR UPDATE ON public.comanda_ajustes FOR EACH ROW EXECUTE FUNCTION trigger_recalcular_ajustes_comanda();
CREATE TRIGGER trg_debitar_estoque_item BEFORE INSERT OR UPDATE OF quantidade, produto_id ON public.comanda_itens FOR EACH ROW EXECUTE FUNCTION app_private.debitar_estoque_item();
CREATE TRIGGER trg_kds_espelhar_item AFTER INSERT OR DELETE OR UPDATE OF quantidade ON public.comanda_itens FOR EACH ROW EXECUTE FUNCTION kds_espelhar_item();
CREATE TRIGGER trigger_atualizar_total_comanda AFTER INSERT OR DELETE OR UPDATE ON public.comanda_itens FOR EACH ROW EXECUTE FUNCTION atualizar_total_comanda();
CREATE TRIGGER trigger_calcular_subtotal_comanda_item BEFORE INSERT OR UPDATE OF quantidade, preco_unitario ON public.comanda_itens FOR EACH ROW EXECUTE FUNCTION calcular_subtotal_comanda_item();
CREATE TRIGGER validar_disponibilidade_lancamento BEFORE INSERT OR UPDATE OF produto_id, quantidade ON public.comanda_itens FOR EACH ROW EXECUTE FUNCTION validar_disponibilidade_lancamento();
CREATE TRIGGER trg_classificar_venda_fechada BEFORE UPDATE ON public.comandas FOR EACH ROW EXECUTE FUNCTION app_private.classificar_venda_fechada();
CREATE TRIGGER trigger_recalcular_divisao_comanda AFTER UPDATE OF quantidade_pessoas ON public.comandas FOR EACH ROW EXECUTE FUNCTION trigger_recalcular_divisao_comanda();
alter table public.comanda_ajustes enable row level security;
grant select,insert,update,delete on public.comanda_ajustes to authenticated;
alter table public.comanda_itens enable row level security;
grant select,insert,update,delete on public.comanda_itens to authenticated;
alter table public.comandas enable row level security;
grant select,insert,update,delete on public.comandas to authenticated;
alter table public.mesas enable row level security;
grant select,insert,update,delete on public.mesas to authenticated;
alter table public.produtos enable row level security;
grant select,insert,update,delete on public.produtos to authenticated;
grant select on public.usuarios,public.categorias to authenticated;
grant select,insert on public.pagamentos to authenticated;
grant execute on function app_private.perfil_atual() to authenticated;
create policy ajustes_staff_delete on public.comanda_ajustes for delete to authenticated using ((app_private.perfil_atual() = ANY (ARRAY['admin'::text, 'gerente'::text])));
create policy ajustes_staff_insert on public.comanda_ajustes for insert to authenticated with check ((app_private.perfil_atual() = ANY (ARRAY['admin'::text, 'gerente'::text])));
create policy ajustes_staff_select on public.comanda_ajustes for select to authenticated using ((app_private.perfil_atual() IS NOT NULL));
create policy ajustes_staff_update on public.comanda_ajustes for update to authenticated using ((app_private.perfil_atual() = ANY (ARRAY['admin'::text, 'gerente'::text]))) with check ((app_private.perfil_atual() = ANY (ARRAY['admin'::text, 'gerente'::text])));
create policy itens_funcionarios_delete on public.comanda_itens for delete to authenticated using ((app_private.perfil_atual() IS NOT NULL));
create policy itens_funcionarios_insert on public.comanda_itens for insert to authenticated with check ((app_private.perfil_atual() IS NOT NULL));
create policy itens_funcionarios_select on public.comanda_itens for select to authenticated using ((app_private.perfil_atual() IS NOT NULL));
create policy itens_funcionarios_update on public.comanda_itens for update to authenticated using ((app_private.perfil_atual() IS NOT NULL)) with check ((app_private.perfil_atual() IS NOT NULL));
create policy comandas_funcionarios_insert on public.comandas for insert to authenticated with check ((app_private.perfil_atual() IS NOT NULL));
create policy comandas_funcionarios_select on public.comandas for select to authenticated using ((app_private.perfil_atual() IS NOT NULL));
create policy comandas_funcionarios_update on public.comandas for update to authenticated using ((app_private.perfil_atual() IS NOT NULL)) with check ((app_private.perfil_atual() IS NOT NULL));
create policy comandas_gestao_delete on public.comandas for delete to authenticated using ((app_private.perfil_atual() = ANY (ARRAY['admin'::text, 'gerente'::text])));
create policy mesas_funcionarios_update on public.mesas for update to authenticated using ((app_private.perfil_atual() IS NOT NULL)) with check ((app_private.perfil_atual() IS NOT NULL));
create policy mesas_gestao_delete on public.mesas for delete to authenticated using ((app_private.perfil_atual() = ANY (ARRAY['admin'::text, 'gerente'::text])));
create policy mesas_gestao_insert on public.mesas for insert to authenticated with check ((app_private.perfil_atual() = ANY (ARRAY['admin'::text, 'gerente'::text])));
create policy mesas_usuarios_select on public.mesas for select to authenticated using ((app_private.perfil_atual() IS NOT NULL));
create policy produtos_admin_atualizar on public.produtos for update to authenticated using ((app_private.perfil_atual() = 'admin'::text)) with check ((app_private.perfil_atual() = 'admin'::text));
create policy produtos_admin_excluir on public.produtos for delete to authenticated using ((app_private.perfil_atual() = 'admin'::text));
create policy produtos_admin_inserir on public.produtos for insert to authenticated with check ((app_private.perfil_atual() = 'admin'::text));
create policy produtos_ver_ativos on public.produtos for select to authenticated using ((app_private.perfil_atual() IS NOT NULL));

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
