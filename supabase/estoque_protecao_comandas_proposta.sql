-- Homologação. Instalar com os novos fluxos de comandas.
begin;
create function app_private.proteger_mutacao_item()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_user not in ('authenticated','anon') then
   if tg_op='DELETE' then return old; end if;
   return new;
 end if;

 if tg_op='DELETE' then
   raise exception 'Retire o item pela operação de cancelamento' using errcode='42501';
 end if;
 if tg_op='UPDATE' and (new.id is distinct from old.id
   or new.comanda_id is distinct from old.comanda_id
   or new.quantidade<old.quantidade) then
   raise exception 'Use a operação de retirada ou transferência da comanda' using errcode='42501';
 end if;

 perform 1 from public.comandas where id=new.comanda_id and status='aberta' for no key update;
 if not found then raise exception 'Comanda não está aberta'; end if;
 return new;
end; $$;
revoke all on function app_private.proteger_mutacao_item() from public,anon,authenticated;
create trigger aa_proteger_mutacao_item before insert or update or delete on public.comanda_itens
 for each row execute function app_private.proteger_mutacao_item();

-- O perfil helper retorna NULL para usuários inativos ou sem vínculo.
create function app_private.definir_disponibilidade_produto(p_id uuid,p_disponivel boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(app_private.perfil_atual(),'') not in ('admin','gerente') then
   raise exception 'Permissão negada' using errcode='42501';
 end if;
 if p_id is null or p_disponivel is null then
   raise exception 'Parâmetros inválidos';
 end if;
 update public.produtos set disponivel=p_disponivel where id=p_id;
 return found;
end; $$;
revoke all on function app_private.definir_disponibilidade_produto(uuid,boolean) from public,anon,authenticated;
grant execute on function app_private.definir_disponibilidade_produto(uuid,boolean) to authenticated;

create or replace function public.definir_disponibilidade_produto(p_id uuid,p_disponivel boolean)
returns boolean language sql security invoker set search_path='' as $$
 select app_private.definir_disponibilidade_produto(p_id,p_disponivel);
$$;
revoke all on function public.definir_disponibilidade_produto(uuid,boolean) from public,anon,authenticated;
grant execute on function public.definir_disponibilidade_produto(uuid,boolean) to authenticated;

create index estoque_comanda_itens_comanda_idx on public.comanda_itens(comanda_id);
commit;
