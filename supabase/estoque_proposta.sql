-- Script de desenvolvimento: validar em banco de testes antes de aplicar.
begin;
alter table public.produtos
 add column if not exists estoque_disponivel integer check (estoque_disponivel >= 0),
 add column if not exists estoque_minimo integer not null default 5 check (estoque_minimo >= 0);
-- NULL significa que o produto não possui controle quantitativo.
create or replace function app_private.debitar_estoque_item()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
 delta integer;
 saldo integer;
begin
 if TG_OP = 'UPDATE' then
   if new.produto_id is distinct from old.produto_id then
     raise exception 'Não altere o produto de um item existente; lance um novo item';
   end if;
   delta := new.quantidade - old.quantidade;
 else
   delta := new.quantidade;
 end if;
 -- Reduções e exclusões não repõem automaticamente mercadoria já preparada.
 if delta <= 0 then return new; end if;
 select estoque_disponivel into saldo from public.produtos
 where id = new.produto_id for update;
 if saldo is null then return new; end if;
 if saldo < delta then
   raise exception 'Estoque insuficiente: % unidade(s) disponível(is)', saldo;
 end if;
 update public.produtos set estoque_disponivel = estoque_disponivel - delta
 where id = new.produto_id;
 return new;
end;
$$;
revoke all on function app_private.debitar_estoque_item() from public, anon, authenticated;
drop trigger if exists trg_debitar_estoque_item on public.comanda_itens;
create trigger trg_debitar_estoque_item before insert or update of quantidade, produto_id
on public.comanda_itens for each row execute function app_private.debitar_estoque_item();
commit;
