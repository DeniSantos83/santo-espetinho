// Execute com Node e @electric-sql/pglite em um ambiente de teste.
import { resumoCooler, somenteCoolersDevolvidos } from '../src/lib/cooler.js'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = new PGlite()
await db.exec(`
  create role anon;
  create role authenticated;
  create table produtos(id uuid primary key default gen_random_uuid(), nome text, preco numeric,
    estoque_disponivel int, ativo boolean default true, disponivel boolean default true);
  create table comandas(id uuid default gen_random_uuid(), status text);
  create table infinitepay_tentativas(comanda_id uuid, status text, link_url text, criado_em timestamptz);
  create table comanda_itens(produto_id uuid, comanda_id uuid, quantidade int, preco_unitario numeric,
    subtotal numeric);
  create function calcular() returns trigger language plpgsql as $$
    begin new.subtotal := new.quantidade * new.preco_unitario; return new; end; $$;
  create trigger trigger_calcular before insert or update of quantidade, preco_unitario
    on comanda_itens for each row execute function calcular();
`)
await db.exec(readFileSync('supabase/migrations/202612150001_cooler.sql','utf8'))
await db.exec(`
  insert into comandas(status) values ('aberta');
  insert into produtos(nome,preco,estoque_disponivel) values ('Cerveja',10,10),('Água',3,10),('Refri',5,10);
  insert into produtos(nome,preco,cooler_ids) select 'Cooler',60,array_agg(id order by preco desc)
    from produtos;
  update produtos set cooler_ids=array[cooler_ids[1],cooler_ids[3],cooler_ids[2]] where nome='Cooler';
`)
const lancar = "insert into comanda_itens(produto_id,comanda_id,quantidade) select p.id,c.id,1 from produtos p,comandas c where nome='Cooler'"
const devolver = valores => db.query("update comanda_itens set cooler=jsonb_set(cooler,'{retornos}',$1::jsonb)",[JSON.stringify(valores)])
async function verificar(total, saldos) {
  const { rows } = await db.query("select subtotal, cooler from comanda_itens")
  assert.equal(Number(rows[0].subtotal), total)
  const estoques = await db.query("select estoque_disponivel from produtos where cooler_ids is null order by preco desc")
  assert.deepEqual(estoques.rows.map(r=>r.estoque_disponivel),saldos)
}
await db.exec(lancar)
await verificar(60,[4,8,8])
await assert.rejects(db.exec(lancar),/insuficiente/)
await devolver([[0,0],[1,1],[0,0]])
await verificar(60,[4,8,9])
await devolver([[4,3],[1,0],[2,2]])
await verificar(23,[7,10,8])
await assert.rejects(db.exec("delete from comanda_itens"),/devolução registrada/)
const item = (await db.query("select cooler from comanda_itens")).rows[0]
assert.deepEqual(resumoCooler(item.cooler), [
  'Cerveja • consumo 2 de 6 • devolução 4',
  'Água • consumo 1 de 2 • devolução 1',
  'Refri • consumo 0 de 2 • devolução 2',
])
await devolver([[4,3],[1,0],[2,2]])
await verificar(23,[7,10,8])
await assert.rejects(devolver([[1,2],[0,0],[0,0]]),/inválida/)
await assert.rejects(devolver([[0,0],[3,2],[0,0]]),/inválida/)
await devolver([[6,6],[2,2],[2,2]])
await verificar(0,[10,10,10])
await devolver([[0,0],[0,0],[0,0]])
await verificar(60,[4,8,8])
await db.exec("delete from comanda_itens; update produtos set preco=90 where nome='Cooler'")
await db.exec(lancar)
await verificar(90,[4,8,8])
await db.exec("update comandas set status='fechada'")
await assert.rejects(devolver([[6,6],[2,2],[2,2]]),/aberta/)
await db.exec(`
  create schema auth;
  create schema app_private;
  create function auth.uid() returns uuid language sql as 'select gen_random_uuid()';
  create function app_private.perfil_atual() returns text language sql as $$select 'admin'::text$$;
  create table mesas(id uuid default gen_random_uuid(),status text,mesa_principal_id uuid,grupo_mesas_id uuid);
  insert into mesas(status) values ('ocupada');
  alter table comandas add column mesa_id uuid, add column fechada_em timestamptz;
  update comandas set status='aberta', mesa_id=(select id from mesas);
  create table pagamentos(comanda_id uuid);
  create table comanda_ajustes(comanda_id uuid);
`)
await db.exec(readFileSync('supabase/migrations/202612150002_cancelamento_cooler.sql','utf8'))
const cancelar = () => db.exec('select cancelar_comanda_individual(id) from comandas')
await devolver([[5,5],[2,2],[2,2]])
await assert.rejects(cancelar(), /consumo/)
await devolver([[6,4],[2,0],[2,2]])
const linhas = (await db.query('select * from comanda_itens')).rows
assert.ok(somenteCoolersDevolvidos(linhas))
assert.ok(!somenteCoolersDevolvidos([...linhas, { quantidade:1, subtotal:0 }]))
await db.exec('insert into pagamentos select id from comandas')
await assert.rejects(cancelar(), /pagamento/)
await db.exec('delete from pagamentos')
await cancelar()
await verificar(0,[8,10,8])
assert.equal((await db.query('select status from comandas')).rows[0].status,'cancelada')
assert.equal((await db.query('select status from mesas')).rows[0].status,'livre')
await assert.rejects(cancelar(), /aberta/)
await db.close()
console.log('Cooler OK')
