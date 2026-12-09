#!/usr/bin/env bash
set -euo pipefail
entrada() {
  psql -X -v ON_ERROR_STOP=1 -c "begin; set local role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true); select public.registrar_entrada_estoque('00000000-0000-0000-0000-000000000021',5,12,'$1','caixa'); commit;"
}
entrada 00000000-0000-0000-0000-000000000041 & a=$!
entrada 00000000-0000-0000-0000-000000000041 & b=$!
entrada 00000000-0000-0000-0000-000000000042 & c=$!
wait "$a"
wait "$b"
wait "$c"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select estoque_disponivel from public.produtos where id='00000000-0000-0000-0000-000000000021') is distinct from 155 then raise exception 'Saldo concorrente incorreto'; end if;
 if (select count(*) from app_private.estoque_movimentacoes) <> 2 then raise exception 'Movimentações concorrentes incorretas'; end if;
end $$;
SQL
