import { useEffect, useMemo, useRef, useState } from "react"
import { Minus, Plus, RefreshCw, ShoppingCart } from "lucide-react"
import { supabase } from "../../lib/supabase"
import InfinitePayPayment from "../../components/pagamentos/InfinitePayPayment"

const depositoId = "0fecd1e1-4340-4417-873a-de8aaade05c2"
const moeda = (valor) => Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const numeroPedido = (numero) => `Balcão ${String(numero).padStart(3, "0")}`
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
  const [pedidos, setPedidos] = useState([])
  const [pedidoAtivo, setPedidoAtivo] = useState(null)
  const [cliente, setCliente] = useState("")
  const [carregandoPedidos, setCarregandoPedidos] = useState(true)
  const [erroPedidos, setErroPedidos] = useState("")
  const idNovoPedido = useRef(null)
  const ocupado = salvando || aguardandoInfinitePay

  async function carregarPedidos() {
    setCarregandoPedidos(true)
    const { data, error } = await supabase.from("pedidos_balcao")
      .select("id,numero,cliente,modalidade,itens,total")
      .eq("status", "aberto").order("numero")
    if (!error) setPedidos(data ?? [])
    setErroPedidos(error
      ? ["PGRST205", "42P01"].includes(error.code)
        ? "A fila de pedidos precisa ser ativada no Supabase."
        : "Não foi possível consultar os pedidos abertos."
      : "")
    setCarregandoPedidos(false)
  }

  async function carregar() {
    setCarregando(true)
    setErro("")
    const [resultadoProdutos, resultadoCategorias] = await Promise.all([
      supabase.from("produtos")
        .select("id,nome,preco,ativo,disponivel,categoria_id,estoque_disponivel")
        .eq("ativo", true).eq("disponivel", true)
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
  useEffect(() => {
    carregar()
    carregarPedidos()
  }, [])

  const lista = useMemo(() => produtos.filter(p => {
    const correspondeNome = p.nome.toLocaleLowerCase("pt-BR")
      .includes(busca.trim().toLocaleLowerCase("pt-BR"))
    const correspondeCategoria = categoriaSelecionada === "todas"
      || p.categoria_id === categoriaSelecionada
    return correspondeNome && correspondeCategoria && (modalidade === "deposito" ? p.categoria_id === depositoId : p.categoria_id !== depositoId)
  }), [produtos, busca, categoriaSelecionada, modalidade])
  const selecionados = useMemo(() => produtos
    .filter(p => (quantidades[p.id] ?? 0) > 0)
    .map(p => ({ ...p, quantidade: quantidades[p.id] })), [produtos, quantidades])
  const itensResumo = pedidoAtivo?.itens.map(p => ({ ...p, id: p.produto_id })) ?? selecionados
  const total = pedidoAtivo ? Number(pedidoAtivo.total)
    : selecionados.reduce((acc, p) => acc + Number(p.preco) * p.quantidade, 0)

  const limite = p => p.estoque_disponivel == null ? 99 : Math.min(99, Number(p.estoque_disponivel))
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

  function abrirNovoPedido() {
    setPedidoAtivo(null)
    setCliente("")
    setQuantidades({})
    setPagamento("pix")
    setCategoriaSelecionada("todas")
    setBusca("")
    setErro("")
    setMensagem("")
    idNovoPedido.current = null
  }

  function abrirPedido(pedido) {
    if (ocupado || (!pedidoAtivo && selecionados.length
      && !window.confirm("Descartar os itens ainda não salvos e abrir este pedido?"))) return
    setPedidoAtivo(pedido)
    setPagamento("pix")
    setErro("")
    setMensagem("")
  }

  async function salvarPedido() {
    if (ocupado || !selecionados.length || estoqueInvalido || total <= 0 || erroPedidos) return
    setSalvando(true)
    setErro("")
    setMensagem("")
    idNovoPedido.current ??= crypto.randomUUID()
    try {
      const { data, error } = await supabase.rpc("salvar_pedido_balcao", {
        p_id: idNovoPedido.current, p_cliente: cliente, p_modalidade: modalidade,
        p_itens: selecionados.map(p => ({ produto_id: p.id, quantidade: p.quantidade })),
      }).single()
      if (error) throw error
      abrirNovoPedido()
      setPedidoAtivo(data)
      setMensagem(`${numeroPedido(data.numero)} salvo.`)
      await carregarPedidos()
    } catch (e) {
      setErro(e?.message || "Não foi possível salvar o pedido. Confira a fila antes de tentar novamente.")
    } finally {
      setSalvando(false)
    }
  }

  async function cancelarPedido() {
    if (!pedidoAtivo || ocupado || !window.confirm(`Cancelar o pedido ${numeroPedido(pedidoAtivo.numero)}?`)) return
    setSalvando(true)
    setErro("")
    try {
      const { error } = await supabase.rpc("cancelar_pedido_balcao", { p_id: pedidoAtivo.id })
      if (error) throw error
      abrirNovoPedido()
      setMensagem("Pedido cancelado.")
      await carregarPedidos()
    } catch (e) {
      setErro(e?.message || "Não foi possível cancelar o pedido.")
      await carregarPedidos()
    } finally {
      setSalvando(false)
    }
  }

  async function registrar(evento) {
    evento.preventDefault()
    if (!itensResumo.length || total <= 0 || ocupado || (!pedidoAtivo && estoqueInvalido)) return
    const referencia = pedidoAtivo ? numeroPedido(pedidoAtivo.numero) : "venda de balcão"
    if (!window.confirm(`Confirmar ${referencia} de ${moeda(total)} em ${meios.find(m => m.value === pagamento)?.label}? O pagamento já foi recebido?`)) return
    setSalvando(true)
    setErro("")
    setMensagem("")
    try {
      const { data, error } = pedidoAtivo
        ? await supabase.rpc("finalizar_pedido_balcao", { p_id: pedidoAtivo.id, p_forma_pagamento: pagamento })
        : await supabase.rpc("registrar_venda_avulsa", {
          p_itens: selecionados.map(p => ({ produto_id: p.id, quantidade: p.quantidade })),
          p_forma_pagamento: pagamento,
        })
      if (error) throw error
      abrirNovoPedido()
      setMensagem(pedidoAtivo ? `${referencia} pago e registrado.` : `Venda registrada com sucesso. Referência: ${String(data).slice(0, 8)}.`)
      await Promise.all([carregar(), carregarPedidos()])
    } catch (e) {
      console.error("Erro ao registrar venda de balcão:", e)
      setErro(e?.message || "Não foi possível registrar a venda. Confira se ela foi lançada antes de tentar novamente.")
    } finally {
      setSalvando(false)
    }
  }

  return <section className="@container mx-auto min-w-0 max-w-5xl space-y-4 pb-12 text-white sm:space-y-5">
    <header>
      <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-400">Atendimento rápido</p>
      <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Venda de balcão</h1>
      <p className="mt-2 text-sm text-slate-400">Sem mesa nem cliente. Registre somente após receber o pagamento.</p>
    </header>
    <section aria-labelledby="pedidos-balcao" className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="pedidos-balcao" className="font-bold">Pedidos em aberto</h2>
        <div className="flex gap-2">
          <button type="button" onClick={carregarPedidos} disabled={carregandoPedidos}
            aria-label="Atualizar pedidos" className="grid size-11 place-items-center rounded-xl border border-slate-700 disabled:opacity-50"><RefreshCw size={17}/></button>
          <button type="button" onClick={abrirNovoPedido} disabled={ocupado || !pedidoAtivo}
            className="min-h-11 rounded-xl bg-orange-600 px-3 font-bold disabled:opacity-50">Novo pedido</button>
        </div>
      </div>
      {erroPedidos && <p role="status" className="text-sm text-amber-200">{erroPedidos}</p>}
      {!erroPedidos && !carregandoPedidos && pedidos.length === 0 && <p className="text-sm text-slate-400">Nenhum pedido em aberto.</p>}
      {pedidos.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 @4xl:grid-cols-3">
          {pedidos.map(pedido => (
            <li key={pedido.id}>
              <button type="button" onClick={() => abrirPedido(pedido)} disabled={ocupado}
                aria-pressed={pedidoAtivo?.id === pedido.id}
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-slate-700 px-3 py-2 text-left text-sm aria-pressed:border-orange-500">
                <span className="min-w-0 wrap-anywhere">
                  <strong>{numeroPedido(pedido.numero)}</strong>
                  {pedido.cliente && <span className="block text-slate-300">{pedido.cliente}</span>}
                </span>
                <span className="shrink-0 text-emerald-300">{moeda(pedido.total)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
    {!pedidoAtivo && (
    <div className="grid grid-cols-2 gap-2" aria-label="Modalidade de venda">{[["espetaria","Espetaria"],["deposito","Depósito"]].map(([valor,rotulo]) => <button key={valor} type="button" disabled={salvando || aguardandoInfinitePay} aria-pressed={modalidade === valor} onClick={() => trocarModalidade(valor)} className={`rounded-xl border p-3 font-bold ${modalidade === valor ? "border-orange-500 bg-orange-600" : "border-slate-700 bg-slate-900"}`}>{rotulo}</button>)}</div>
    )}
    {erro && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-4 text-red-200">{erro}</div>}
    {mensagem && <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-emerald-200">{mensagem}</div>}
    {!pedidoAtivo && <a href="#resumo-venda-balcao"
      className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-orange-400 @4xl:hidden">
      Ver resumo da venda
      <span className="shrink-0 tabular-nums text-emerald-300">{moeda(total)}</span>
    </a>}
    <div className={pedidoAtivo ? "mx-auto w-full max-w-xl" : "grid grid-cols-1 items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_350px] @4xl:gap-5"}>
      {!pedidoAtivo && <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-3 sm:p-4">
        <div className="flex gap-2">
          <input aria-label="Buscar produto" className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-white" placeholder="Buscar produto..." value={busca} onChange={e => setBusca(e.target.value)} />
          <button type="button" onClick={carregar} aria-label="Atualizar produtos" className="grid size-12 shrink-0 place-items-center rounded-xl border border-slate-700"><RefreshCw size={19}/></button>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-2" aria-label="Filtrar produtos por categoria">
          <button type="button" onClick={() => setCategoriaSelecionada("todas")}
            aria-pressed={categoriaSelecionada === "todas"}
            className={`min-h-11 max-w-full shrink-0 rounded-full border px-3 py-1 text-sm font-semibold wrap-anywhere sm:px-4 ${categoriaSelecionada === "todas" ? "border-orange-500 bg-orange-600 text-white" : "border-slate-700 bg-slate-950 text-slate-300"}`}>
            Todos
          </button>
          {categorias.filter(c => modalidade === "deposito" ? c.id === depositoId : c.id !== depositoId).map(categoria => (
            <button key={categoria.id} type="button" onClick={() => setCategoriaSelecionada(categoria.id)}
              aria-pressed={categoriaSelecionada === categoria.id}
              className={`min-h-11 max-w-full shrink-0 rounded-full border px-3 py-1 text-sm font-semibold wrap-anywhere sm:px-4 ${categoriaSelecionada === categoria.id ? "border-orange-500 bg-orange-600 text-white" : "border-slate-700 bg-slate-950 text-slate-300"}`}>
              {categoria.nome}
            </button>
          ))}
        </div>
        {!carregando && <p className="text-xs text-slate-400" role="status">{lista.length} produto(s) encontrado(s)</p>}
        {carregando ? <p className="mt-5 text-slate-400">Carregando produtos...</p> :
          lista.length === 0 ? <p className="mt-5 text-slate-400">Nenhum produto encontrado com os filtros selecionados.</p> :
          <div className="mt-4 divide-y divide-slate-800">
            {lista.map(p => <div key={p.id} className="flex items-center justify-between gap-2 py-3 sm:gap-3">
              <div className="min-w-0"><p className="font-semibold wrap-anywhere">{p.nome}</p><p className="text-sm text-emerald-300">{moeda(p.preco)}</p>{p.estoque_disponivel != null && <p className="text-xs text-slate-400">{p.estoque_disponivel === 0 ? "Esgotado" : `Estoque: ${p.estoque_disponivel} un.`}</p>}</div>
              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                <button type="button" aria-label={`Remover ${p.nome}`} disabled={ocupado || !quantidades[p.id]} onClick={() => alterar(p.id,-1)} className="flex size-11 items-center justify-center rounded-lg border border-slate-700 disabled:opacity-40"><Minus size={17}/></button>
                <span className="w-5 text-center font-bold tabular-nums sm:w-6">{quantidades[p.id] || 0}</span>
                <button type="button" aria-label={`Adicionar ${p.nome}`} disabled={salvando || aguardandoInfinitePay || (quantidades[p.id] || 0) >= limite(p)} onClick={() => alterar(p.id,1)} className="flex size-11 items-center justify-center rounded-lg bg-orange-600 disabled:opacity-40"><Plus size={17}/></button>
              </div>
            </div>)}
          </div>}
      </div>}
      <form onSubmit={registrar} className="min-w-0 space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-3 sm:p-5">
        <h2 id="resumo-venda-balcao" tabIndex={-1} className="flex scroll-mt-28 items-center gap-2 text-lg font-bold"><ShoppingCart size={21} className="shrink-0"/> {pedidoAtivo ? numeroPedido(pedidoAtivo.numero) : `Resumo da venda · ${modalidade === "deposito" ? "Depósito" : "Espetaria"}`}</h2>
        {pedidoAtivo?.cliente && <p className="text-sm text-slate-300 wrap-anywhere">{pedidoAtivo.cliente}</p>}
        {itensResumo.length === 0 ? <p className="text-sm text-slate-400">Selecione os produtos.</p> :
          <div className="space-y-2">{itensResumo.map(p => <div key={p.id} className="flex justify-between gap-2 text-sm"><span className="min-w-0 wrap-anywhere">{p.quantidade}× {p.nome}</span><strong className="shrink-0 tabular-nums">{moeda(p.quantidade * Number(p.preco))}</strong></div>)}</div>}
        <div className="flex items-center justify-between border-t border-slate-700 pt-4"><span>Total</span><strong className="text-xl tabular-nums text-emerald-300 sm:text-2xl">{moeda(total)}</strong></div>
        {!pedidoAtivo && !erroPedidos && (
          <div className="space-y-2">
            <label htmlFor="venda-cliente" className="block text-sm font-semibold">Nome do cliente (opcional)</label>
            <input id="venda-cliente" value={cliente} onChange={e => setCliente(e.target.value)} maxLength={100}
              disabled={ocupado} className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white" />
            <button type="button" onClick={salvarPedido}
              disabled={ocupado || carregando || carregandoPedidos || estoqueInvalido || total <= 0}
              className="min-h-11 w-full rounded-xl border border-orange-500 px-3 font-semibold disabled:opacity-50">Salvar pedido</button>
          </div>
        )}
        <label htmlFor="venda-meio" className="block text-sm font-semibold">Pagamento recebido por</label>
        <select id="venda-meio" value={pagamento} onChange={e=>setPagamento(e.target.value)} disabled={salvando} className="min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white">
          {meios.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
        {estoqueInvalido && <p role="alert" className="text-red-300">Quantidade acima do estoque disponível. Ajuste os itens.</p>}
        {!pedidoAtivo && selecionados.length > 0 && total >= 1 && !estoqueInvalido && <InfinitePayPayment
          tipo="avulsa"
          itens={selecionados.map(p=>({produto_id:p.id,quantidade:p.quantidade}))}
          onPendingChange={setAguardandoInfinitePay}
          onPaid={()=>{setQuantidades({});setPagamento("pix");setMensagem("Venda InfinitePay confirmada e registrada.");}}
        />}
        <button type="submit" disabled={ocupado || (!pedidoAtivo && (carregando || estoqueInvalido)) || !itensResumo.length || total <= 0} className="min-h-12 w-full rounded-xl bg-orange-600 px-4 font-bold text-white disabled:opacity-50">{salvando ? "Registrando..." : "Registrar venda paga"}</button>
        {pedidoAtivo && <button type="button" onClick={cancelarPedido} disabled={ocupado}
          className="min-h-11 w-full rounded-xl border border-slate-700 px-3 font-semibold text-red-300 disabled:opacity-50">Cancelar pedido</button>}
      </form>
    </div>
  </section>
}
