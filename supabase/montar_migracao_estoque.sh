#!/usr/bin/env bash
# Emite a migração candidata. A execução ocorre somente após a homologação.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

printf '%s\n' 'BEGIN;' 'SET LOCAL lock_timeout = '\''5s'\'';'
cat <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid='public.comanda_itens'::regclass
      AND tgname='trg_debitar_estoque_item'
      AND tgfoid=pg_catalog.to_regprocedure('app_private.debitar_estoque_item()')
      AND tgenabled IN ('O','A')
  ) OR pg_catalog.to_regprocedure('public.recalcular_valores_comanda(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Estrutura de comandas incompatível com a migração de estoque';
  END IF;
END;
$$;
SQL
for etapa in \
  estoque_vinculado_proposta.sql \
  estoque_movimentacoes_proposta.sql \
  estoque_reposicao_proposta.sql \
  estoque_historico_proposta.sql \
  estoque_vinculado_debito_proposta.sql \
  estoque_estorno_proposta.sql \
  estoque_remocao_proposta.sql \
  estoque_remocao_api_proposta.sql \
  estoque_mesas_proposta.sql \
  estoque_fechamento_mesa_proposta.sql \
  estoque_vinculo_validacao_proposta.sql \
  estoque_protecao_comandas_proposta.sql
do
  sed -E '/^(begin|commit);$/Id' "$etapa"
done
printf '%s\n' 'COMMIT;'
