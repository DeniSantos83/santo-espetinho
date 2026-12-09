import { useEffect, useMemo, useState } from "react"
import { Minus, Plus, RefreshCw, ShoppingCart } from "lucide-react"
import { supabase } from "../../lib/supabase"
import InfinitePayPayment from "../../components/pagamentos/InfinitePayPayment"

const depositoId = "0fecd1e1-4340-4417-873a-de8aaade05c2"
const moeda = (valor) => Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const meios = [
  { value: "pix", label: "Pix" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "debito", label: "Débito" },
  { value: "credito", label: "Crédito" },
]

export default function VendaAvulsaPage() {
  const [modalidade, setModalidade] = useState("espetaria")
  const [produtos, setProdutos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [categoriaSelecionada, setCategoriaSelecionada] = useState("todas")
  const [quantidades, setQuantidades] = useState({})
  const [busca, setBusca] = useState("")
  const [pagamento, setPagamento] = useState("pix")
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [aguardandoInfinitePay, setAguardandoInfinitePay] = useState(false)
  const [erro, setErro] = useState("")
  const [mensagem, setMensagem] = useState("")

  async function carregar() {
    setCarregando(true)
    setErro("")
    const [resultadoProdutos, resultadoCategorias] = await Promise.all([
      supabase.from("produtos")
        .select("id,nome,preco,ativo,disponivel,categoria_id,estoque_disponivel,estoque_produto_base_id,estoque_fator")
        .eq("ativo", true)
        .order("nome", { ascending: true }),
      supabase.from("categorias")
        .select("id,nome")
        .eq("ativa", true)
        .order("ordem", { ascending: true })
        .order("nome", { ascending: true }),
    ])
    if (resultadoProdutos.error || resultadoCategorias.error) {
      setErro("Não foi possível carregar os produtos e categorias.")
    } else {
      setProdutos(resultadoProdutos.data ?? [])
      setCategorias(resultadoCategorias.data ?? [])
    }
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [])

  const lista = useMemo(() => produtos.filter(p => {
    if (p.disponivel !== true) return false
    const correspondeNome = p.nome.toLocaleLowerCase("pt-BR")
      .includes(busca.trim().toLocaleLowerCase("pt-BR"))
    const correspondeCategoria = categoriaSelecionada === "todas"
      || p.categoria_id === categoriaSelecionada
    return correspondeNome && correspondeCategoria && (modalidade === "deposito" ? p.categoria_id === depositoId : p.categoria_id !== depositoId)
  }), [produtos, busca, categoriaSelecionada, modalidade])
  const selecionados = useMemo(() => produtos
    .filter(p => (quantidades[p.id] ?? 0) > 0)
    .map(p => ({ ...p, quantidade: quantidades[p.id] })), [produtos, quantidades])
  const total = selecionados.reduce((acc, p) => acc + Number(p.preco) * p.quantidade, 0)

  const baseDe = p => p.estoque_produto_base_id || p.id
  const fatorDe = p => p.estoque_produto_base_id ? Number(p.estoque_fator) : 1
  const saldoDe = p => p.estoque_produto_base_id
    ? (produtos.find(b => b.id === p.estoque_produto_base_id)?.estoque_disponivel ?? 0)
    : p.estoque_disponivel
  const consumoOutros = p => selecionados.filter(i => i.id !== p.id && baseDe(i) === baseDe(p)).reduce((n,i) => n + i.quantidade * fatorDe(i),0)
  const limite = p => saldoDe(p) == null ? 99 : Math.max(0, Math.min(99, Math.floor((Number(saldoDe(p)) - consumoOutros(p)) / fatorDe(p))))
  const estoqueInvalido = selecionados.some(p => p.quantidade > limite(p))

  function trocarModalidade(valor) {
    if (valor === modalidade || salvando || aguardandoInfinitePay) return
    if (selecionados.length && !window.confirm("Limpar os itens selecionados e trocar a modalidade?")) return
    setQuantidades({})
    setCategoriaSelecionada("todas")
    setBusca("")
    setModalidade(valor)
  }

  function alterar(id, delta) {
    const produto = produtos.find(p => p.id === id)
    if (!produto || aguardandoInfinitePay || salvando) return
    setMensagem("")
    setQuantidades(anterior => ({
      ...anterior, [id]: Math.max(0, Math.min(limite(produto), (anterior[id] ?? 0) + delta))
    }))
  }

  async function registrar(evento) {
    evento.preventDefault()
    if (!selecionados.length || total <= 0 || salvando || aguardandoInfinitePay || estoqueInvalido) return
    if (!window.confirm(`Confirmar venda de balcão de ${moeda(total)} em ${meios.find(m => m.value === pagamento)?.label}? O pagamento já foi recebido?`)) return
    setSalvando(true)
    setErro("")
    setMensagem("")
    try {
      const { data, error } = await supabase.rpc("registrar_venda_avulsa", {
        p_itens: selecionados.map(p => ({ produto_id: p.id, quantidade: p.quantidade })),
        p_forma_pagamento: pagamento,
      })
      if (error) throw error
      setQuantidades({})
      setPagamento("pix")
      setMensagem(`Venda registrada com sucesso. Referência: ${String(data).slice(0, 8)}.`)
      await carregar()
    } catch (e) {
      console.error("Erro ao registrar venda de balcão:", e)
      setErro(e?.message || "Não foi possível registrar a venda. Confira se ela foi lançada antes de tentar novamente.")
    } finally {
      setSalvando(false)
    }
  }

  return <section className="mx-auto max-w-5xl space-y-5 pb-12 text-white">
    <header>
      <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-400">Atendimento rápido</p>
      <h1 className="mt-2 text-3xl font-bold">Venda de balcão</h1>
      <p className="mt-2 text-sm text-slate-400">Sem mesa nem cliente. Registre somente após receber o pagamento.</p>
    </header>
    <div className="grid grid-cols-2 gap-2" aria-label="Modalidade de venda">{[["espetaria","Espetaria"],["deposito","Depósito"]].map(([valor,rotulo]) => <button key={valor} type="button" disabled={salvando || aguardandoInfinitePay} aria-pressed={modalidade === valor} onClick={() => trocarModalidade(valor)} className={`rounded-xl border p-3 font-bold ${modalidade === valor ? "border-orange-500 bg-orange-600" : "border-slate-700 bg-slate-900"}`}>{rotulo}</button>)}</div>
    {erro && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-red-200">{erro}</div>}
    {mensagem && <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-emerald-200">{mensagem}</div>}
    <div className="grid gap-5 lg:grid-cols-[1fr_350px]">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex gap-2">
          <input aria-label="Buscar produto" className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-white" placeholder="Buscar produto..." value={busca} onChange={e => setBusca(e.target.value)} />
          <button type="button" onClick={carregar} aria-label="Atualizar produtos" className="rounded-xl border border-slate-700 px-3"><RefreshCw size={19}/></button>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-2" aria-label="Filtrar produtos por categoria">
          <button type="button" onClick={() => setCategoriaSelecionada("todas")}
            aria-pressed={categoriaSelecionada === "todas"}
            className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold ${categoriaSelecionada === "todas" ? "border-orange-500 bg-orange-600 text-white" : "border-slate-700 bg-slate-950 text-slate-300"}`}>
            Todos
          </button>
          {categorias.filter(c => modalidade === "deposito" ? c.id === depositoId : c.id !== depositoId).map(categoria => (
            <button key={categoria.id} type="button" onClick={() => setCategoriaSelecionada(categoria.id)}
              aria-pressed={categoriaSelecionada === categoria.id}
              className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold ${categoriaSelecionada === categoria.id ? "border-orange-500 bg-orange-600 text-white" : "border-slate-700 bg-slate-950 text-slate-300"}`}>
              {categoria.nome}
            </button>
          ))}
        </div>
        {!carregando && <p className="text-xs text-slate-400" role="status">{lista.length} produto(s) encontrado(s)</p>}
        {carregando ? <p className="mt-5 text-slate-400">Carregando produtos...</p> :
          lista.length === 0 ? <p className="mt-5 text-slate-400">Nenhum produto encontrado com os filtros selecionados.</p> :
          <div className="mt-4 divide-y divide-slate-800">
            {lista.map(p => <div key={p.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0"><p className="font-semibold">{p.nome}</p><p className="text-sm text-emerald-300">{moeda(p.preco)}</p>{saldoDe(p) != null && <p className="text-xs text-slate-400">{limite(p) === 0 ? "Esgotado" : `Disponível: ${limite(p)} ${p.estoque_produto_base_id ? "embalagem(ns)" : "un."}`}</p>}</div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" aria-label={`Remover ${p.nome}`} disabled={salvando || !quantidades[p.id]} onClick={() => alterar(p.id,-1)} className="flex size-10 items-center justify-center rounded-lg border border-slate-700 disabled:opacity-40"><Minus size={17}/></button>
                <span className="w-6 text-center font-bold">{quantidades[p.id] || 0}</span>
                <button type="button" aria-label={`Adicionar ${p.nome}`} disabled={salvando || aguardandoInfinitePay || (quantidades[p.id] || 0) >= limite(p)} onClick={() => alterar(p.id,1)} className="flex size-10 items-center justify-center rounded-lg bg-orange-600 disabled:opacity-40"><Plus size={17}/></button>
              </div>
            </div>)}
          </div>}
      </div>
      <form onSubmit={registrar} className="h-fit space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingCart size={21}/> Resumo da venda · {modalidade === "deposito" ? "Depósito" : "Espetaria"}</h2>
        {selecionados.length === 0 ? <p className="text-sm text-slate-400">Selecione os produtos.</p> :
          <div className="space-y-2">{selecionados.map(p => <div key={p.id} className="flex justify-between gap-2 text-sm"><span>{p.quantidade}× {p.nome}</span><strong>{moeda(p.quantidade * Number(p.preco))}</strong></div>)}</div>}
        <div className="flex items-center justify-between border-t border-slate-700 pt-4"><span>Total</span><strong className="text-2xl text-emerald-300">{moeda(total)}</strong></div>
        <label htmlFor="venda-meio" className="block text-sm font-semibold">Pagamento recebido por</label>
        <select id="venda-meio" value={pagamento} onChange={e=>setPagamento(e.target.value)} disabled={salvando} className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white">
          {meios.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
        {estoqueInvalido && <p role="alert" className="text-red-300">Quantidade acima do estoque disponível. Ajuste os itens.</p>}
        {selecionados.length>0 && total>=1 && !estoqueInvalido && <InfinitePayPayment
          tipo="avulsa"
          itens={selecionados.map(p=>({produto_id:p.id,quantidade:p.quantidade}))}
          onPendingChange={setAguardandoInfinitePay}
          onPaid={()=>{setQuantidades({});setPagamento("pix");setMensagem("Venda InfinitePay confirmada e registrada.");}}
        />}
                <button type="submit" disabled={salvando || carregando || aguardandoInfinitePay || estoqueInvalido || !selecionados.length || total <= 0} className="min-h-12 w-full rounded-xl bg-orange-600 px-4 font-bold text-white disabled:opacity-50">{salvando ? "Registrando..." : "Registrar venda paga"}</button>
      </form>
    </div>
  </section>
}
