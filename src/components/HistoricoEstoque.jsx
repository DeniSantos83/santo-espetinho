import { useEffect, useState } from "react"
import { supabase } from "../lib/supabase"

export default function HistoricoEstoque({ produtos = [], revisao = 0 }) {
  const [produto, setProduto] = useState("")
  const [atualizar, setAtualizar] = useState(0)
  const [itens, setItens] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState("")
  useEffect(() => {
    let ativo = true
    setCarregando(true)
    setErro("")
    setItens([])
    async function carregar() {
      try {
        const { data, error } = await supabase.rpc("listar_movimentacoes_estoque", { p_produto_id: produto || null })
        if (error) throw error
        if (ativo) setItens(data ?? [])
      } catch (e) {
        console.error(e)
        if (ativo) setErro("Não foi possível consultar o histórico.")
      } finally {
        if (ativo) setCarregando(false)
      }
    }
    carregar()
    return () => { ativo = false }
  }, [produto, atualizar, revisao])
  return <section className="space-y-3 rounded-2xl border border-slate-500/30 p-4">
    <h3 className="text-xl font-bold">Histórico de estoque</h3>
    <p className="text-sm opacity-70">Últimas 100 movimentações do filtro selecionado.</p>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Filtrar histórico por produto" className="rounded-xl border border-slate-500/40 bg-transparent px-3 py-2" value={produto} onChange={e => setProduto(e.target.value)}>
        <option value="">Todos os produtos</option>
        {produtos.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
      <button type="button" className="rounded-xl border border-slate-500/40 px-3 py-2" onClick={() => setAtualizar(v => v+1)}>Atualizar histórico</button>
    </div>
    {carregando ? <p role="status">Carregando...</p> : erro ? <p role="alert">{erro}</p> : !itens.length ? <p>Nenhuma movimentação encontrada.</p> :
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Data","Produto","Tipo","Quantidade","Saldo anterior","Novo saldo","Responsável","Observação"].map(t => <th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>
        {itens.map(m => <tr key={m.id} className="border-t border-slate-500/30"><td className="p-2 whitespace-nowrap">{new Date(m.criado_em).toLocaleString("pt-BR")}</td><td className="p-2">{m.produto}</td><td className="p-2">{m.tipo}</td><td className="p-2">{Number(m.quantidade_fisica)>0?"+":""}{m.quantidade_fisica}</td><td className="p-2">{m.saldo_anterior}</td><td className="p-2">{m.saldo_posterior}</td><td className="p-2">{m.operador}</td><td className="p-2">{m.motivo || "—"}</td></tr>)}
      </tbody></table></div>}
  </section>
}
