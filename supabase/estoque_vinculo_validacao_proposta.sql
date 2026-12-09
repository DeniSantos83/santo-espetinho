-- Homologação. Aplicar depois de instalar débito e estorno transacionais.
begin;
create function app_private.validar_estoque_vinculado()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.estoque_produto_base_id is not null then
   if tg_op='UPDATE' and new.estoque_produto_base_id is not distinct from old.estoque_produto_base_id
     and new.ativo is not distinct from old.ativo then
     return new;
   end if;
   perform 1 from public.produtos
     where id=new.estoque_produto_base_id and estoque_produto_base_id is null
       and estoque_disponivel is not null and ativo is true for update;
   if not found then raise exception 'Selecione um estoque principal ativo com saldo controlado'; end if;
 end if;
 if (new.estoque_produto_base_id is not null or new.estoque_disponivel is null or new.ativo is not true)
   and exists(select 1 from public.produtos where estoque_produto_base_id=new.id) then
   raise exception 'Remova os vínculos antes de alterar este estoque principal';
 end if;
 return new;
end; $$;
revoke all on function app_private.validar_estoque_vinculado() from public,anon,authenticated;
create trigger validar_estoque_vinculado
 before insert or update of estoque_produto_base_id,estoque_disponivel,ativo on public.produtos
 for each row execute function app_private.validar_estoque_vinculado();
alter table public.produtos drop constraint estoque_vinculo_em_homologacao;
commit;
