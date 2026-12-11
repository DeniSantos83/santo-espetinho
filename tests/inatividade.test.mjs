import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estadoInatividade, LIMITE_INATIVIDADE as limite } from '../src/lib/inatividade.mjs'
test('sem aviso antes dos cinco minutos finais', () => assert.deepEqual(estadoInatividade(0, limite - 300001), { expirado:false, aviso:0 }))
test('aviso de cinco minutos', () => assert.deepEqual(estadoInatividade(0, limite - 300000), { expirado:false, aviso:300 }))
test('último segundo', () => assert.deepEqual(estadoInatividade(0, limite - 1), { expirado:false, aviso:1 }))
test('expiração exata e após suspensão', () => {
  for (const agora of [limite, limite + 3600000]) assert.deepEqual(estadoInatividade(0, agora), { expirado:true, aviso:0 })
})
test('atividade recente reinicia contagem', () => assert.deepEqual(estadoInatividade(limite - 1000, limite), { expirado:false, aviso:0 }))
