import { PGlite } from "@electric-sql/pglite"
import { readFileSync } from "node:fs"
import assert from "node:assert/strict"

const db = new PGlite()
await db.exec(`
create schema app_private;
create schema auth;
create role anon;
create role authenticated;
create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
create table usuarios(auth_id uuid default auth.uid(),ativo boolean default true,perfil text,nome text);
insert into usuarios(perfil,nome) values ('admin','Caixa');
create table mesas(id uuid default gen_random_uuid(),numero int);
insert into mesas(numero) values(2);
create table comandas(id uuid default gen_random_uuid(),mesa_id uuid,status text);
insert into comandas(mesa_id,status) select id,'aberta' from mesas;
create table produtos(id uuid default gen_random_uuid(),nome text,setor_preparo text);
insert into produtos(nome,setor_preparo) values('Carne','churrasqueira'),('Caldo','cozinha'),('Agua','nenhum');
create table comanda_itens(id uuid primary key default gen_random_uuid(),comanda_id uuid,produto_id uuid,quantidade int,observacao text,criado_em timestamptz default now());
insert into comanda_itens(comanda_id,produto_id,quantidade,observacao) select c.id,p.id,2,'Teste' from comandas c,produtos p;
`)
await db.exec(readFileSync("supabase/migrations/202612160001_envio_pedido.sql","utf8"))
const run=async (sql,params=[]) => (await db.query("select "+sql+" as resposta",params)).rows[0].resposta
const id=await run("(select id from comandas)")
const key=await run("parear_pos()")
const poll=()=>run("central_pos($1,'{churrasqueira}')",[key])
const enviar=(grupos=null)=>run("pedido_pos($1,$2)",[id,grupos && JSON.stringify(grupos)])
assert.equal(await poll(),null)
const {grupos}=await enviar()
assert.deepEqual(grupos.map(g=>g.online),[true,false])
await enviar(grupos)
await assert.rejects(enviar(grupos),/mudou/)
const cupom=await poll()
assert.equal(cupom.itens[0].nome,"Carne")
assert.equal(await poll(),null)
await run("central_pos($1,'{churrasqueira}',$2,$3,true)",[key,cupom.id,cupom.tentativa])
assert.deepEqual((await enviar()).historico.map(h=>h.estado).sort(),["manual","windows"])
await run("pedido_pos($1,null,$2)",[id,cupom.id])
assert.equal((await poll()).copia,true)
await db.exec("update comanda_itens set quantidade=1; update comanda_itens set quantidade=3")
assert.equal((await enviar()).grupos[0].itens[0].quantidade,2)
await db.exec("update usuarios set perfil='garcom'")
await assert.rejects(run("parear_pos()"),/gerência/)
await run("pedido_pos($1)",[id])
await db.close()
console.log("Fila de impressão OK")
