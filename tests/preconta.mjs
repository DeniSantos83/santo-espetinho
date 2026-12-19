import assert from "node:assert/strict"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createServer } from "vite"

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  plugins: [{
    name: "supabase-offline",
    enforce: "pre",
    load(id) {
      if (id.endsWith("/lib/supabase.js")) return "export const supabase = {}"
    },
  }],
})
try {
  const { ModalPreConta } = await vite.ssrLoadModule("/src/pages/admin/ComandasPage.jsx")
  const render = itens => renderToStaticMarkup(createElement(ModalPreConta, {
    nomeMesa: "Mesa 1", comanda: { id: "teste", aberta_em: "2026-12-01T18:00:00Z" }, itens,
  }))
  const agua = { id: 1, produtos: { nome: "Água" }, quantidade: 2, preco_unitario: 3 }
  assert.match(render([agua]), /2x Água.*6,00/)
  const cooler = {
    id: 2, produtos: { nome: "Cooler" }, quantidade: 1, subtotal: 52,
    cooler: { itens: [{ nome: "Amstel", qtd: 6 }], retornos: [[2, 2]] },
  }
  assert.match(render([agua, cooler]), /1x Cooler.*Amstel • consumo 4 de 6 • devolução 2.*58,00/)
  console.log("Pré-conta OK")
} finally {
  await vite.close()
}
