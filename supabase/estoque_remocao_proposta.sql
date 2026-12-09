-- Homologação. Depende das propostas de débito e estorno.
begin;
create table app_private.estoque_retiradas_item (
 id uuid primary key default gen_random_uuid(),
 item_id uuid not null,
 comanda_id uuid not null,
 operador_auth_id uuid not null,
 quantidade integer not null check (quantidade>0),
 devolvido boolean not null,
 motivo text not null,
 criado_em timestamptz not null default now()
);
alter table app_private.estoque_retiradas_item enable row level security;
revoke all on app_private.estoque_retiradas_item from public,anon,authenticated;

create function app_private.remover_item_com_estoque(
 p_item uuid,p_comanda uuid,p_quantidade_atual integer,p_quantidade integer,p_devolver boolean,p_motivo text
) returns void language plpgsql security definer set search_path='' as $$
declare
 i public.comanda_itens%rowtype;
 m record;
 restante integer := p_quantidade;
 unidades_retiradas integer;
 perfil text := coalesce(app_private.perfil_atual(),'');
begin
 if auth.uid() is null or perfil not in ('admin','gerente','garcom')
    or (p_devolver is true and perfil not in ('admin','gerente')) then
   raise exception 'Operação não autorizada' using errcode='42501';
 end if;
 if p_item is null or p_comanda is null or p_quantidade_atual is null
    or p_quantidade is null or p_quantidade<=0 or p_quantidade>p_quantidade_atual
    or p_devolver is null or nullif(btrim(p_motivo),'') is null or length(p_motivo)>500 then
   raise exception 'Informe quantidade, devolução e motivo (até 500 caracteres)';
 end if;

 perform 1 from public.comandas where id=p_comanda and status='aberta' for update;
 if not found then raise exception 'Comanda não está aberta'; end if;
 select * into i from public.comanda_itens where id=p_item and comanda_id=p_comanda for update;
 if not found or p_quantidade_atual is distinct from i.quantidade then
   raise exception 'O item foi alterado. Atualize a comanda e tente novamente';
 end if;

 insert into app_private.estoque_retiradas_item(item_id,comanda_id,operador_auth_id,quantidade,devolvido,motivo)
 values (i.id,i.comanda_id,auth.uid(),p_quantidade,p_devolver,btrim(p_motivo));

 -- Debitar primeiro as baixas mais recentes. Cada retirada sem devolução
 -- também esgota o direito de estornar as unidades correspondentes.
 for m in
   select s.id,s.fator,l.unidades
   from app_private.estoque_lotes_item l
   join app_private.estoque_movimentacoes s on s.id=l.movimento_id
   where l.item_id=i.id
   order by s.criado_em desc,s.id desc
   for update of l
 loop
   exit when restante=0;
   unidades_retiradas := least(restante,m.unidades);
   if p_devolver then
     perform app_private.estornar_saida_estoque(m.id,unidades_retiradas::bigint*m.fator,btrim(p_motivo));
   end if;
   if unidades_retiradas=m.unidades then
     delete from app_private.estoque_lotes_item where item_id=i.id and movimento_id=m.id;
   else
     update app_private.estoque_lotes_item set unidades=m.unidades-unidades_retiradas
       where item_id=i.id and movimento_id=m.id;
   end if;
   restante := restante-unidades_retiradas;
 end loop;

 if p_devolver and restante<>0 then
   raise exception 'Histórico insuficiente para devolução segura';
 end if;
 if p_quantidade=i.quantidade then
   delete from public.comanda_itens where id=i.id;
 else
   update public.comanda_itens set quantidade=quantidade-p_quantidade where id=i.id;
 end if;
 perform public.recalcular_valores_comanda(i.comanda_id);
end; $$;
revoke all on function app_private.remover_item_com_estoque(uuid,uuid,integer,integer,boolean,text)
 from public,anon,authenticated;
commit;
