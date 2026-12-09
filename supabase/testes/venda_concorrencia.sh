#!/usr/bin/env bash
set -euo pipefail
psql -X -v ON_ERROR_STOP=1 <<'SQL'
alter table app_private.estoque_movimentacoes add column produto_vendido_id uuid, add column item_origem_id uuid, add column comanda_id uuid;
create table public.itens_teste(id uuid primary key default gen_random_uuid(), produto_id uuid, comanda_id uuid, quantidade integer);
insert into public.produtos values ('00000000-0000-0000-0000-000000000022','Caixa teste',true,null,null,'00000000-0000-0000-0000-000000000021',12);
SQL
psql -X -v ON_ERROR_STOP=1 -f supabase/estoque_vinculado_debito_proposta.sql
psql -X -v ON_ERROR_STOP=1 -c 'create trigger debito_teste before insert on public.itens_teste for each row execute function app_private.debitar_estoque_item();'
psql -X -v ON_ERROR_STOP=1 -c "begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true); select public.registrar_entrada_estoque('00000000-0000-0000-0000-000000000021',5,12,'00000000-0000-0000-0000-000000000051','caixa'); commit;" & a=$!
psql -X -v ON_ERROR_STOP=1 -c "insert into public.itens_teste(produto_id,quantidade) values ('00000000-0000-0000-0000-000000000022',2);" & b=$!
wait "$a"
wait "$b"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select estoque_disponivel from public.produtos where id='00000000-0000-0000-0000-000000000021') is distinct from 191 then raise exception 'Saldo venda/reposição incorreto'; end if;
 if (select count(*) from app_private.estoque_movimentacoes where tipo='saida' and quantidade_fisica=-24) <> 1 then raise exception 'Débito de caixa incorreto'; end if;
end $$;
SQL
