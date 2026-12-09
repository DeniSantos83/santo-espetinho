-- Homologação: executar somente após estoque_vinculado_proposta.sql.
-- Não remover o bloqueio estoque_vinculo_em_homologacao até concluir os testes.
begin;
create or replace function app_private.debitar_estoque_item()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 delta bigint;
 origem uuid;
 fator integer;
 saldo integer;
 base_vinculada uuid;
begin
 if tg_op='UPDATE' then
   if new.produto_id is distinct from old.produto_id then
     raise exception 'Não é permitido alterar o produto de um item';
   end if;
   delta := new.quantidade::bigint-old.quantidade::bigint;
 else delta := new.quantidade; end if;
 if delta<=0 then return new; end if;
 select estoque_produto_base_id, estoque_fator into origem,fator
 from public.produtos where id=new.produto_id for update;
 if not found then raise exception 'Produto inexistente'; end if;
 if origem is null then origem:=new.produto_id; fator:=1; end if;
 select estoque_disponivel, estoque_produto_base_id into saldo,base_vinculada
 from public.produtos where id=origem for update;
 if not found or base_vinculada is not null then raise exception 'Estoque principal inválido'; end if;
 if saldo is null then
   if origem<>new.produto_id then raise exception 'Estoque principal sem controle'; end if;
   return new;
 end if;
 delta:=delta*fator;
 if saldo<delta then raise exception 'Estoque insuficiente: % unidade(s) física(s) disponível(is)',saldo; end if;
 update public.produtos set estoque_disponivel=estoque_disponivel-delta::integer where id=origem;
 return new;
end; $$;
revoke all on function app_private.debitar_estoque_item() from public,anon,authenticated;
commit;
-- Pendências: validar configuração concorrente, guardar origem/fator por movimento,
-- estornos, transferências, pagamento pendente e testes de concorrência.
