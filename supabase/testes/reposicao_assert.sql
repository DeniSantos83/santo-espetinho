begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',true);
do $$
declare a jsonb; b jsonb;
begin
 a := public.registrar_entrada_estoque('00000000-0000-0000-0000-000000000021',5,12,'00000000-0000-0000-0000-000000000031','caixa');
 b := public.registrar_entrada_estoque('00000000-0000-0000-0000-000000000021',5,12,'00000000-0000-0000-0000-000000000031','caixa');
 if a is distinct from b or (a->>'saldo_posterior')::int is distinct from 95 then raise exception 'Falha na reposição idempotente'; end if;
 if (select count(*) from public.listar_movimentacoes_estoque(null)) <> 1 then raise exception 'Histórico duplicado'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000012',true);
do $$ begin
 begin
  perform public.registrar_entrada_estoque('00000000-0000-0000-0000-000000000021',1,1,'00000000-0000-0000-0000-000000000032',null);
  raise exception 'Garçom conseguiu repor';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
rollback;
