import { useEffect, useMemo, useState } from "react"
import {
  ChevronDown,
  Printer,
  ArrowRightLeft,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react"
import { supabase } from "../../lib/supabase"

export default function GerenciarComandaModal({
  comanda,
  nomeMesa,
  aoFechar,
  aoAtualizar,
  podeDevolverEstoque = false,
}) {
  const [produtos, setProdutos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [itens, setItens] = useState([])

  const [busca, setBusca] = useState("")
  const [categoriaSelecionada, setCategoriaSelecionada] =
    useState("todas")

  const [produtoComObservacao, setProdutoComObservacao] =
    useState(null)

  const [observacao, setObservacao] = useState("")
  const [carregando, setCarregando] = useState(true)
  const [processando, setProcessando] = useState(null)
  const [erro, setErro] = useState("")
  const [mensagem, setMensagem] = useState("")
  const [mostrarItensMobile, setMostrarItensMobile] = useState(false)
  const [outrasComandas, setOutrasComandas] = useState([])
  const [itemParaTransferir, setItemParaTransferir] = useState(null)
  const [destinoTransferencia, setDestinoTransferencia] = useState("")
  const [quantidadeTransferencia, setQuantidadeTransferencia] = useState(1)
  const [erroTransferencia, setErroTransferencia] = useState("")

  useEffect(() => {
    carregarDados()
  }, [comanda.id])

  async function carregarDados() {
    setCarregando(true)
    setErro("")

    try {
      const [
        resultadoProdutos,
        resultadoCategorias,
        resultadoItens,
        resultadoComandas,
      ] = await Promise.all([
        supabase
          .from("produtos")
          .select(`
            id,
            nome,
            descricao,
            preco,
            ativo,
            disponivel,
            estoque_disponivel,
            estoque_minimo,
            estoque_produto_base_id,
            estoque_fator,
            porcao_extra,
            escolher_ponto,
            escolher_acompanhamento,
            categoria_id,
            categorias (
              id,
              nome
            )
          `)
          .eq("ativo", true)
          .order("nome", { ascending: true }),

        supabase
          .from("categorias")
          .select("id, nome, ativa, ordem")
          .eq("ativa", true)
          .order("ordem", { ascending: true })
          .order("nome", { ascending: true }),

        supabase
          .from("comanda_itens")
          .select(`
            id,
            comanda_id,
            produto_id,
            quantidade,
            preco_unitario,
            subtotal,
            observacao,
            criado_em,
            produtos (
              id,
              nome,
              setor_preparo
            )
          `)
          .eq("comanda_id", comanda.id)
          .order("criado_em", { ascending: true }),

        supabase
          .from("comandas")
          .select("id, cliente, mesa_id, status")
          .eq("mesa_id", comanda.mesa_id)
          .eq("status", "aberta")
          .neq("id", comanda.id)
          .order("aberta_em", { ascending: true }),
      ])

      if (resultadoProdutos.error) {
        throw resultadoProdutos.error
      }

      if (resultadoCategorias.error) {
        throw resultadoCategorias.error
      }

      if (resultadoItens.error) {
        throw resultadoItens.error
      }

      if (resultadoComandas.error) {
        throw resultadoComandas.error
      }

      const catalogo = resultadoProdutos.data ?? []
      const estoquePorProduto = new Map(catalogo.map(produto => [produto.id, produto.estoque_disponivel]))
      setProdutos(catalogo.filter(p => p.categoria_id !== "0fecd1e1-4340-4417-873a-de8aaade05c2").map(produto => {
        if (!produto.estoque_produto_base_id) return produto
        return {
          ...produto,
          estoque_disponivel: Math.floor((estoquePorProduto.get(produto.estoque_produto_base_id) ?? 0) / produto.estoque_fator),
          estoque_minimo: 0,
        }
      }))
      setCategorias((resultadoCategorias.data ?? []).filter(c => c.id !== "0fecd1e1-4340-4417-873a-de8aaade05c2"))
      setItens(resultadoItens.data ?? [])
      setOutrasComandas(resultadoComandas.data ?? [])
    } catch (erroCarregamento) {
      console.error("Erro ao carregar dados da comanda:", erroCarregamento)
      setErro("Não foi possível carregar os dados da comanda.")
      setProdutos([])
      setCategorias([])
      setItens([])
      setOutrasComandas([])
    } finally {
      setCarregando(false)
    }
  }

  async function adicionarProduto(produto, observacaoItem = null, quantidade = 1) {
    if (produto.estoque_disponivel != null && quantidade > Number(produto.estoque_disponivel)) {
      setErro("Estoque insuficiente. Atualize a comanda para consultar o saldo.")
      return false
    }
    if (produto.disponivel === false) {
      setErro("Produto indisponível. Atualize a comanda para consultar a disponibilidade.")
      return
    }
    setErro("")
    setMensagem("")
    setProcessando(`produto-${produto.id}`)

    try {
      const itemExistente = itens.find(
        (item) =>
          item.produto_id === produto.id &&
          normalizarTexto(item.observacao) ===
            normalizarTexto(observacaoItem)
      )

      if (itemExistente) {
        const { error } = await supabase
          .from("comanda_itens")
          .update({
            quantidade: Number(itemExistente.quantidade) + quantidade,
          })
          .eq("id", itemExistente.id)
          .eq("comanda_id", comanda.id)
          .eq("quantidade", itemExistente.quantidade)
          .select("id")
          .single()

        if (error) throw error
      } else {
        const { error } = await supabase
          .from("comanda_itens")
          .insert({
            comanda_id: comanda.id,
            produto_id: produto.id,
            quantidade,
            preco_unitario: Number(produto.preco),
            observacao: observacaoItem?.trim() || null,
          })

        if (error) throw error
      }

      setMensagem(`${produto.nome} adicionado à comanda.`)

      await carregarDados()
      await atualizarComandaPai()
      return true
    } catch (erroAdicao) {
      console.error("Erro ao adicionar produto:", erroAdicao)
      setErro(/estoque insuficiente/i.test(erroAdicao?.message || "") ? erroAdicao.message : "Não foi possível adicionar o produto.")
      return false
    } finally {
      setProcessando(null)
    }
  }

  async function alterarQuantidade(item, novaQuantidade) {
    if (novaQuantidade < Number(item.quantidade)) {
      await removerItem(item, Number(item.quantidade) - novaQuantidade)
      return
    }

    setErro("")
    setMensagem("")
    setProcessando(`item-${item.id}`)

    try {
      const { error } = await supabase
        .from("comanda_itens")
        .update({
          quantidade: novaQuantidade,
        })
        .eq("id", item.id)
        .eq("comanda_id", comanda.id)
        .eq("quantidade", item.quantidade)
        .select("id")
        .single()

      if (error) throw error

      await carregarDados()
      await atualizarComandaPai()
    } catch (erroAlteracao) {
      console.error("Erro ao alterar quantidade:", erroAlteracao)
      setErro("Não foi possível alterar a quantidade.")
    } finally {
      setProcessando(null)
    }
  }

  async function removerItem(item, quantidade = Number(item.quantidade)) {
    const nome = item.produtos?.nome ?? "produto"
    const devolver = podeDevolverEstoque && window.confirm(
      `Retirar ${quantidade} un. de “${nome}”. O produto retornou fisicamente ao estoque? Confirme para devolver ao estoque.`
    )
    if (!devolver && !window.confirm(
      `Confirma retirar ${quantidade} un. de “${nome}” sem devolver ao estoque?`
    )) return

    const motivo = window.prompt("Informe o motivo da retirada:")
    if (!motivo?.trim()) return

    setErro("")
    setMensagem("")
    setProcessando(`item-${item.id}`)

    try {
      const { error } = await supabase.rpc("remover_item_com_estoque", {
        p_item: item.id,
        p_comanda: comanda.id,
        p_quantidade_atual: Number(item.quantidade),
        p_quantidade: quantidade,
        p_devolver: devolver,
        p_motivo: motivo.trim(),
      })

      if (error) throw error

      setMensagem("Produto removido da comanda.")

      await carregarDados()
      await atualizarComandaPai()
    } catch (erroRemocao) {
      console.error("Erro ao remover item:", erroRemocao)
      setErro(erroRemocao.message || "Não foi possível remover o produto.")
    } finally {
      setProcessando(null)
    }
  }


  function abrirTransferenciaItem(item) {
    if (processando || outrasComandas.length === 0) return
    setItemParaTransferir(item)
    setDestinoTransferencia(outrasComandas[0].id)
    setQuantidadeTransferencia(1)
    setErro("")
    setMensagem("")
  }

  function fecharTransferenciaItem() {
    if (processando) return
    setItemParaTransferir(null)
    setDestinoTransferencia("")
    setQuantidadeTransferencia(1)
  }

  async function transferirItem(evento) {
    evento.preventDefault()
    if (!itemParaTransferir || processando) return
    const quantidade = Number(quantidadeTransferencia)
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > Number(itemParaTransferir.quantidade)) {
      setErroTransferencia("Informe uma quantidade válida, dentro do saldo disponível.")
      return
    }
    if (!outrasComandas.some(c => c.id === destinoTransferencia)) {
      setErroTransferencia("Selecione outra comanda aberta na mesma mesa.")
      return
    }

    const destino = outrasComandas.find(c => c.id === destinoTransferencia)
    if (!window.confirm(
      `Transferir ${quantidade} unidade(s) de ${itemParaTransferir.produtos?.nome || "produto"} para ${destino?.cliente || "outra comanda"}?`
    )) return

    setProcessando("transferencia")
    setErroTransferencia("")
    try {
      const { error } = await supabase.rpc("transferir_item_comanda", {
        p_item_id: itemParaTransferir.id,
        p_comanda_origem_id: comanda.id,
        p_quantidade_atual: Number(itemParaTransferir.quantidade),
        p_comanda_destino_id: destinoTransferencia,
        p_quantidade: quantidade,
      })
      if (error) throw error

      setItemParaTransferir(null)
      setDestinoTransferencia("")
      setQuantidadeTransferencia(1)
      setMensagem("Produto transferido. Os valores das comandas foram recalculados.")
      await carregarDados()
      await atualizarComandaPai()
    } catch (erroTransferencia) {
      console.error("Erro ao transferir item:", erroTransferencia)
      setErroTransferencia(erroTransferencia?.message || "Não foi possível transferir o produto.")
    } finally {
      setProcessando(null)
    }
  }

  function abrirObservacaoProduto(produto) {
    setProdutoComObservacao(produto)
    setObservacao("")
  }

  function fecharObservacaoProduto() {
    setProdutoComObservacao(null)
    setObservacao("")
  }

  async function confirmarProdutoComObservacao(evento, detalhes, quantidade) {
    evento.preventDefault()

    if (!produtoComObservacao) return

    const sucesso = await adicionarProduto(produtoComObservacao, detalhes, quantidade)
    if (sucesso) fecharObservacaoProduto()
  }

  async function atualizarComandaPai() {
    if (aoAtualizar) {
      await aoAtualizar()
    }
  }

  const produtosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()

    return produtos.filter((produto) => {
      const correspondeBusca =
        !termo ||
        produto.nome?.toLowerCase().includes(termo) ||
        produto.descricao?.toLowerCase().includes(termo)

      const correspondeCategoria =
        categoriaSelecionada === "todas" ||
        (categoriaSelecionada === "porcoes-extras" ? produto.porcao_extra === true : !produto.porcao_extra && String(produto.categoria_id) === String(categoriaSelecionada))

      return correspondeBusca && correspondeCategoria
    })
  }, [produtos, busca, categoriaSelecionada])

  const produtosPorCategoria = useMemo(() => {
    return produtosFiltrados.reduce((grupos, produto) => {
      const nomeCategoria =
        produto.porcao_extra ? "Porções extras" : (produto.categorias?.nome ?? "Outros")

      if (!grupos[nomeCategoria]) {
        grupos[nomeCategoria] = []
      }

      grupos[nomeCategoria].push(produto)

      return grupos
    }, {})
  }, [produtosFiltrados])

  function abrirPreviaImpressao(tipo) {
    const janela = window.open("", "_blank", "width=440,height=700")
    if (!janela) {
      setErro("Permita pop-ups para abrir a prévia de impressão.")
      return
    }
    janela.opener = null
    const doc = janela.document
    doc.title = "Espetaria — Prévia de impressão"
    const style = doc.createElement("style")
    style.textContent = "@page{size:80mm auto;margin:4mm} body{font:14px monospace;color:#111;background:white;max-width:72mm;margin:12px auto} h2,h3{text-align:center} p{white-space:pre-wrap;overflow-wrap:anywhere} section{border-bottom:1px dashed #333;padding:8px 0} button{padding:12px;width:100%;margin:8px 0}@media print{button,.aviso{display:none}}"
    doc.head.append(style)
    const add = (parent, tag, value) => {
      const el = doc.createElement(tag)
      el.textContent = value
      parent.append(el)
      return el
    }
    const aviso = add(doc.body, "p", "PRÉVIA — comanda completa. Não é envio automático de novos pedidos.")
    aviso.className = "aviso"
    const btn = add(doc.body, "button", "Imprimir / salvar PDF")
    btn.onclick = () => janela.print()
    const grupos = tipo === "conta" ? [["CONFERÊNCIA DA CONTA", itens]] : [
      ["CHURRASQUEIRA", itens.filter(i => i.produtos?.setor_preparo === "churrasqueira")],
      ["COZINHA", itens.filter(i => i.produtos?.setor_preparo === "cozinha")]
    ]
    let impressos = 0
    for (const [titulo, grupo] of grupos) {
      if (!grupo.length) continue
      if (impressos++) add(doc.body, "p", "---------------- CORTE AQUI ----------------")
      const sec = doc.createElement("section")
      doc.body.append(sec)
      add(sec, "h3", "NOVA ESPETARIA BAR")
      add(sec, "h2", titulo)
      add(sec, "p", "PRÉVIA / CONFERÊNCIA")
      add(sec, "p", String(nomeMesa ?? "Comanda") + "\n" + (comanda.cliente || "") + "\n" + new Date().toLocaleString("pt-BR"))
      for (const item of grupo) {
        add(sec, "p", item.quantidade + "x " + (item.produtos?.nome || "Produto") + (tipo === "conta" ? " — " + formatarMoeda(Number(item.subtotal ?? item.quantidade * item.preco_unitario)) : ""))
        if (item.observacao) add(sec, "p", item.observacao.split("|").map(s => s.trim()).join("\n"))
      }
      if (tipo === "conta") add(sec, "h3", "Consumo: " + formatarMoeda(totalComanda))
    }
    if (!impressos) add(doc.body, "p", "Nenhum item para este tipo de impressão.")
    if (tipo === "conta") add(doc.body, "p", "Valores de consumo; ajustes e divisão são calculados no fechamento.")
  }

  const quantidadeTotalItens = itens.reduce(
    (total, item) => total + Number(item.quantidade ?? 0),
    0
  )

  const totalComanda = itens.reduce(
    (total, item) =>
      total +
      Number(
        item.subtotal ??
          Number(item.quantidade) *
            Number(item.preco_unitario)
      ),
    0
  )

  return (
    <div className="fixed inset-0 z-50 bg-black/85 p-0 sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="gerenciar-comanda-titulo" className="mx-auto flex h-full w-full max-w-7xl flex-col overflow-hidden bg-slate-950 sm:h-[calc(100dvh-2rem)] sm:rounded-3xl sm:border sm:border-slate-700">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="gerenciar-comanda-titulo" className="truncate text-xl font-bold tracking-tight text-white">
              Gerenciar comanda
            </h2>

            <p className="mt-1 truncate text-sm text-slate-400">
              {nomeMesa}
              {comanda.cliente
                ? ` • Cliente: ${comanda.cliente}`
                : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 p-2 text-slate-300 transition hover:bg-slate-800 hover:text-white"
            aria-label="Fechar gerenciamento da comanda"
          >
            <X size={24} />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(330px,390px)]">
          <main className="min-h-0 min-w-0 overflow-y-auto p-4 pb-24 sm:p-6 lg:pb-6">
            <div className="relative">
              <Search
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
              />

              <input
                type="search"
                value={busca}
                onChange={(evento) =>
                  setBusca(evento.target.value)
                }
                aria-label="Pesquisar produto"
                placeholder="Pesquisar produto..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 py-3 pl-11 pr-4 text-white outline-none placeholder:text-slate-600 focus:border-orange-500"
              />
            </div>

            <div aria-label="Categorias dos produtos" className="mt-3 flex gap-2 overflow-x-auto pb-2">
              <button
                type="button"
                onClick={() => setCategoriaSelecionada("todas")}
                className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                  categoriaSelecionada === "todas"
                    ? "border-orange-500 bg-orange-600 text-white"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                }`}
              >
                Todos
              </button>

              {produtos.some(p => p.porcao_extra) && <button type="button" onClick={()=>setCategoriaSelecionada("porcoes-extras")} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${categoriaSelecionada === "porcoes-extras" ? "border-orange-500 bg-orange-600 text-white" : "border-slate-700 bg-slate-900 text-slate-300"}`}>Porções extras</button>}
              {categorias.map((categoria) => (
                <button
                  key={categoria.id}
                  type="button"
                  onClick={() =>
                    setCategoriaSelecionada(categoria.id)
                  }
                  className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                    String(categoriaSelecionada) ===
                    String(categoria.id)
                      ? "border-orange-500 bg-orange-600 text-white"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {categoria.nome}
                </button>
              ))}
            </div>

            {erro && (
              <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {erro}
              </div>
            )}

            {mensagem && (
              <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
                {mensagem}
              </div>
            )}

            {carregando ? (
              <div className="mt-6 flex min-h-52 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 text-slate-400">
                <RefreshCw
                  size={20}
                  className="mr-2 animate-spin"
                />
                Carregando produtos...
              </div>
            ) : produtosFiltrados.length === 0 ? (
              <div className="mt-6 flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900 p-6 text-center">
                <ShoppingCart
                  size={42}
                  className="text-slate-500"
                />

                <h3 className="mt-4 font-bold text-white">
                  Nenhum produto encontrado
                </h3>

                <p className="mt-1 text-sm text-slate-400">
                  Altere a pesquisa ou a categoria.
                </p>
              </div>
            ) : (
              <div className="mt-6 space-y-7">
                {Object.entries(produtosPorCategoria).map(
                  ([categoria, produtosCategoria]) => (
                    <section key={categoria}>
                      <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-400">
                        {categoria}
                      </h3>

                      <div className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                        {produtosCategoria.map((produto) => (
                          <ProdutoCard
                            key={produto.id}
                            produto={produto}
                            processando={
                              processando ===
                              `produto-${produto.id}`
                            }
                            aoAdicionar={() =>
                              abrirObservacaoProduto(produto)
                            }
                            aoAdicionarComObservacao={() =>
                              abrirObservacaoProduto(produto)
                            }
                          />
                        ))}
                      </div>
                    </section>
                  )
                )}
              </div>
            )}
          </main>

          {mostrarItensMobile && <button type="button" aria-label="Fechar painel de itens" onClick={() => setMostrarItensMobile(false)} className="fixed inset-0 z-[55] bg-black/70 lg:hidden" />}
          <aside aria-label="Itens da comanda" className={`${mostrarItensMobile ? "fixed inset-x-0 bottom-0 z-[56] flex max-h-[88dvh] rounded-t-3xl shadow-2xl" : "hidden"} min-h-0 flex-col border-t border-slate-700 bg-slate-900 lg:static lg:z-auto lg:flex lg:max-h-none lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none`}>
            <div className="border-b border-slate-800 px-5 py-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-white">
                    Itens da comanda
                  </h3>

                  <p className="mt-1 text-sm text-slate-400">
                    {quantidadeTotalItens}{" "}
                    {quantidadeTotalItens === 1
                      ? "produto"
                      : "produtos"}
                  </p>
                </div>

                <button type="button" onClick={() => setMostrarItensMobile(false)} aria-label="Voltar aos produtos" className="rounded-lg border border-slate-700 p-2 text-slate-300 lg:hidden"><X size={18}/></button>
                <button
                  type="button"
                  onClick={carregarDados}
                  disabled={carregando}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
                  title="Atualizar itens"
                >
                  <RefreshCw
                    size={18}
                    className={carregando ? "animate-spin" : ""}
                  />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {itens.length === 0 ? (
                <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 p-5 text-center">
                  <ShoppingCart
                    size={38}
                    className="text-slate-600"
                  />

                  <p className="mt-3 font-medium text-slate-300">
                    Comanda sem produtos
                  </p>

                  <p className="mt-1 text-sm text-slate-500">
                    Selecione um produto ao lado.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {itens.map((item) => (
                    <ItemComanda
                      key={item.id}
                      item={item}
                      processando={
                        processando === `item-${item.id}`
                      }
                      aoDiminuir={() =>
                        alterarQuantidade(
                          item,
                          Number(item.quantidade) - 1
                        )
                      }
                      aoAumentar={() =>
                        alterarQuantidade(
                          item,
                          Number(item.quantidade) + 1
                        )
                      }
                      aoRemover={() => removerItem(item)}
                      aoTransferir={outrasComandas.length ? () => abrirTransferenciaItem(item) : null}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="shrink-0 border-t border-slate-800 bg-slate-950 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-slate-400">
                  Total da comanda
                </span>

                <strong className="text-2xl font-extrabold text-emerald-300 sm:text-3xl">
                  {formatarMoeda(totalComanda)}
                </strong>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" disabled={!itens.length || !!processando} onClick={() => abrirPreviaImpressao("pedido")} className="rounded-xl border border-orange-500 p-3 text-sm font-bold text-orange-300 disabled:opacity-50"><Printer size={16} className="inline mr-1"/>Prévia dos pedidos</button>
                <button type="button" disabled={!itens.length || !!processando} onClick={() => abrirPreviaImpressao("conta")} className="rounded-xl border border-slate-600 p-3 text-sm font-bold text-white disabled:opacity-50"><Printer size={16} className="inline mr-1"/>Prévia da conta</button>
              </div>
              <button
                type="button"
                onClick={aoFechar}
                className="mt-4 min-h-12 w-full rounded-xl bg-orange-600 px-4 py-3 font-bold text-white transition hover:bg-orange-500"
              >
                Concluir lançamento
              </button>
            </div>
          </aside>
        </div>
        <button type="button" onClick={() => setMostrarItensMobile(true)}
          aria-label={`Ver comanda com ${quantidadeTotalItens} produtos, total ${formatarMoeda(totalComanda)}`}
          className="flex shrink-0 items-center justify-between gap-3 border-t border-orange-500/30 bg-orange-600 px-4 py-3 text-left text-white lg:hidden">
          <span className="flex items-center gap-3"><ShoppingCart size={21}/><span><strong className="block text-sm">Ver comanda</strong><span className="text-xs text-orange-100">{quantidadeTotalItens} itens</span></span></span>
          <span className="flex items-center gap-2 font-extrabold">{formatarMoeda(totalComanda)} <ChevronDown className="rotate-180" size={17}/></span>
        </button>
      </div>

      {itemParaTransferir && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4" role="presentation">
          <form onSubmit={transferirItem} role="dialog" aria-modal="true" aria-labelledby="transferir-item-titulo"
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 id="transferir-item-titulo" className="text-lg font-bold text-white">Transferir produto</h3>
                <p className="mt-1 text-sm text-slate-400">{itemParaTransferir.produtos?.nome ?? "Produto"}</p>
              </div>
              <button type="button" onClick={fecharTransferenciaItem} disabled={Boolean(processando)}
                aria-label="Cancelar transferência" className="rounded-lg border border-slate-700 p-2 text-slate-300"><X size={18}/></button>
            </div>
            <label htmlFor="comanda-destino" className="mt-5 block text-sm font-semibold text-slate-200">Comanda de destino</label>
            <select id="comanda-destino" value={destinoTransferencia}
              onChange={e=>setDestinoTransferencia(e.target.value)} disabled={Boolean(processando)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white">
              {outrasComandas.map(c=><option key={c.id} value={c.id}>{c.cliente || `Comanda ${c.id.slice(0,8)}`}</option>)}
            </select>
            <label htmlFor="quantidade-transferencia" className="mt-4 block text-sm font-semibold text-slate-200">
              Quantidade (até {itemParaTransferir.quantidade})
            </label>
            <input id="quantidade-transferencia" type="number" min="1" max={itemParaTransferir.quantidade} step="1" required
              value={quantidadeTransferencia} onChange={e=>setQuantidadeTransferencia(e.target.value)}
              disabled={Boolean(processando)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-white" />
            {erroTransferencia && <p role="alert" className="mt-3 text-sm text-red-300">{erroTransferencia}</p>}
            <p className="mt-3 text-xs text-slate-400">O valor do produto sai da comanda de origem e entra na conta de destino, mantendo o preço original.</p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button type="button" onClick={fecharTransferenciaItem} disabled={Boolean(processando)}
                className="min-h-12 rounded-xl border border-slate-700 font-semibold text-slate-300">Cancelar</button>
              <button type="submit" disabled={Boolean(processando) || outrasComandas.length === 0}
                className="min-h-12 rounded-xl bg-orange-600 font-semibold text-white disabled:opacity-50">
                {processando === "transferencia" ? "Transferindo..." : "Transferir"}
              </button>
            </div>
          </form>
        </div>
      )}

      {produtoComObservacao && (
        <ModalObservacao
          produto={produtoComObservacao}
          observacao={observacao}
          processando={
            processando ===
            `produto-${produtoComObservacao.id}`
          }
          aoAlterarObservacao={setObservacao}
          aoConfirmar={confirmarProdutoComObservacao}
          aoFechar={fecharObservacaoProduto}
        />
      )}
    </div>
  )
}

function ProdutoCard({
  produto,
  processando,
  aoAdicionar,
  aoAdicionarComObservacao,
}) {
  return (
    <article className="group flex min-h-44 flex-col rounded-2xl border border-slate-700/70 bg-slate-900 p-4 transition hover:border-orange-500/50 hover:shadow-lg hover:shadow-orange-950/20">
      <div className="flex-1">
        <p className="font-bold text-white">
          {produto.nome}
        </p>

        {produto.descricao ? (
          <p className="mt-1 line-clamp-2 text-sm text-slate-400">
            {produto.descricao}
          </p>
        ) : (
          <p className="mt-1 text-xs text-slate-600">
            Toque para adicionar
          </p>
        )}

        <p className="mt-3 text-lg font-bold text-emerald-300 sm:text-xl">
          {formatarMoeda(produto.preco)}
        </p>
      </div>

      {produto.estoque_disponivel != null && <p className={`mt-2 text-xs font-semibold ${produto.estoque_disponivel <= produto.estoque_minimo ? "text-amber-300" : "text-slate-300"}`}>{Number(produto.estoque_disponivel) === 0 ? "Esgotado" : `Estoque: ${produto.estoque_disponivel} un.`}</p>}
      {produto.disponivel === false && <p className="mt-2 text-xs font-semibold text-amber-300">Temporariamente indisponível</p>}
      <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          onClick={aoAdicionar}
          disabled={processando || produto.disponivel === false || (produto.estoque_disponivel != null && Number(produto.estoque_disponivel) <= 0)}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange-600 px-3 py-3 font-semibold text-white transition group-hover:bg-orange-500 disabled:opacity-50"
        >
          {processando ? (
            <RefreshCw
              size={17}
              className="animate-spin"
            />
          ) : (
            <Plus size={18} />
          )}

          Adicionar
        </button>

        <button
          type="button"
          onClick={aoAdicionarComObservacao}
          disabled={processando || produto.disponivel === false || (produto.estoque_disponivel != null && Number(produto.estoque_disponivel) <= 0)}
          title={produto.disponivel === false ? "Produto indisponível" : "Adicionar com observação"}
          aria-label={`Adicionar ${produto.nome} com observação`} className="min-h-11 rounded-xl border border-slate-700 px-3 text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
        >
          <ChevronDown size={18} />
        </button>
      </div>
    </article>
  )
}

function ItemComanda({
  item,
  processando,
  aoDiminuir,
  aoAumentar,
  aoRemover,
  aoTransferir,
}) {
  return (
    <article className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-white">
            {item.produtos?.nome ??
              "Produto não encontrado"}
          </p>

          <p className="mt-1 text-sm text-slate-400">
            {formatarMoeda(item.preco_unitario)} cada
          </p>
        </div>

        <button
          type="button"
          onClick={aoRemover}
          disabled={processando}
          title="Remover item" aria-label={`Remover ${item.produtos?.nome ?? "item"}`}
          className="rounded-lg p-2 text-red-300 transition hover:bg-red-500/10 disabled:opacity-50"
        >
          <Trash2 size={17} />
        </button>
      </div>

      {aoTransferir && (
        <button type="button" onClick={aoTransferir} disabled={processando}
          className="mt-2 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-orange-500/40 text-sm font-semibold text-orange-300 disabled:opacity-50">
          <ArrowRightLeft size={15}/> Transferir para outra comanda
        </button>
      )}
      {item.observacao && (
        <div className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {item.observacao}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex items-center rounded-xl border border-slate-700">
          <button
            type="button"
            onClick={aoDiminuir}
            disabled={processando}
            aria-label={`Diminuir quantidade de ${item.produtos?.nome ?? "item"}`} className="rounded-l-xl p-3 text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Minus size={16} />
          </button>

          <span className="min-w-11 border-x border-slate-700 px-2 py-2 text-center font-bold text-white">
            {item.quantidade}
          </span>

          <button
            type="button"
            onClick={aoAumentar}
            disabled={processando}
            aria-label={`Aumentar quantidade de ${item.produtos?.nome ?? "item"}`} className="rounded-r-xl p-3 text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus size={16} />
          </button>
        </div>

        <strong className="text-emerald-300">
          {formatarMoeda(
            item.subtotal ??
              Number(item.quantidade) *
                Number(item.preco_unitario)
          )}
        </strong>
      </div>
    </article>
  )
}

function ModalObservacao({
  produto,
  observacao,
  processando,
  aoAlterarObservacao,
  aoConfirmar,
  aoFechar,
}) {
  const [quantidade, setQuantidade] = useState(1)
  const [ponto, setPonto] = useState("")
  const [acompanhamento, setAcompanhamento] = useState("Vinagrete + farofa")
  const [saborBebida, setSaborBebida] = useState("")
  const [tipoAcucar, setTipoAcucar] = useState("Padrão de açúcar")
  const nome = produto.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const categoria = (produto.categorias?.nome || "").toLowerCase()
  const saboresBebida = /refrigerante.*lata/.test(nome) ? ["Coca-Cola", "Coca-Zero", "Guaraná", "Guaraná Zero", "Fanta"] : /^suco(?:s)?(?:\s|$)/.test(nome) ? ["Maracujá", "Goiaba", "Laranja", "Acerola"] : []
  const personalizarAcucar = /caipirinha|caipiroska|caipiro[sç]ca/.test(nome)
  const espetinho = !produto.porcao_extra && (produto.escolher_acompanhamento ?? /espet/.test(nome + " " + categoria))
  const exigePonto = !produto.porcao_extra && (produto.escolher_ponto ?? (espetinho && /picanha|cupim|carne|alcatra|file|maminha|contra|bovino/.test(nome))) && !/frango|porco|suino|linguica/.test(nome)
  const categoriaNormalizada = categoria.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  const sugestoes = (() => {
    if (personalizarAcucar || /drinks?/.test(categoriaNormalizada) || /gin.*tonica/.test(nome)) return ["Sem gelo", "Pouco gelo", "Bastante gelo"]
    if (/cerveja|chope|chopp|amstel|heineken|brahma|spaten|skol/.test(nome)) return ["Com copo", "Sem copo", "Bem gelada"]
    if (/refrigerante|coca|guarana|fanta|sprite|agua|suco|monster/.test(nome)) return ["Sem gelo", "Com gelo", "Com limão"]
    if (espetinho || /espet/.test(categoriaNormalizada)) return ["Sem cebola", "Sem vinagrete", "Sem sal", "Trazer junto com a cerveja"]
    if (/petisco|porc/.test(categoriaNormalizada) || produto.porcao_extra) return ["Sem cebola", "Sem sal", "Molho à parte"]
    if (/cald/.test(categoriaNormalizada)) return ["Sem pimenta", "Sem cheiro-verde", "Sem cebola"]
    if (/sobremesa/.test(categoriaNormalizada)) return ["Servir depois da refeição"]
    return []
  })()
  const exemploObservacao = sugestoes.length ? "Ex.: " + sugestoes.slice(0, 2).map(s => s.toLowerCase()).join(", ") + "..." : "Informe uma observação, se necessário..."

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
      <div className="max-h-[90dvh] overflow-y-auto w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="font-bold text-white">
              Personalizar pedido
            </h3>

            <p className="mt-1 text-sm text-slate-400">
              {produto.nome}
            </p>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X size={21} />
          </button>
        </div>

        <form onSubmit={evento => {
          evento.preventDefault()
          if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 99 || (exigePonto && !ponto) || (saboresBebida.length > 0 && !saboresBebida.includes(saborBebida))) return
          const detalhes = [saboresBebida.length > 0 && "Sabor: " + saborBebida, exigePonto && "Ponto: " + ponto, espetinho && "Acompanhamento: " + acompanhamento, personalizarAcucar && "Açúcar: " + tipoAcucar, observacao.trim()].filter(Boolean).join(" | ")
          aoConfirmar(evento, detalhes || null, quantidade)
        }} className="space-y-3 p-5">
          <label className="block text-sm text-slate-300">Quantidade
            <input type="number" min="1" max={produto.estoque_disponivel == null ? 99 : Math.min(99, Number(produto.estoque_disponivel))} required value={quantidade} onChange={e=>setQuantidade(Number(e.target.value))} className="block w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white"/>
          </label>
          {saboresBebida.length > 0 && <label className="block text-sm text-slate-300">Escolha a bebida
            <select required value={saborBebida} onChange={e=>setSaborBebida(e.target.value)} className="block w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white">
              <option value="">Selecione uma opção</option>
              {saboresBebida.map(v=><option key={v} value={v}>{v}</option>)}
            </select>
          </label>}
          {personalizarAcucar && <label className="block text-sm text-slate-300">Preparação do açúcar
            <select required value={tipoAcucar} onChange={e=>setTipoAcucar(e.target.value)} className="block w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white">
              {["Sem açúcar","Padrão de açúcar","Adoçante"].map(opcao=><option key={opcao} value={opcao}>{opcao}</option>)}
            </select>
          </label>}
          {exigePonto && <label className="block text-sm text-slate-300">Ponto da carne
            <select required value={ponto} onChange={e=>setPonto(e.target.value)} className="block w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white">
              <option value="">Selecione o ponto</option>
              {["Mal passada","Ao ponto","Bem passada"].map(v=><option key={v}>{v}</option>)}
            </select>
          </label>}
          {espetinho && <label className="block text-sm text-slate-300">Acompanhamento
            <select value={acompanhamento} onChange={e=>setAcompanhamento(e.target.value)} className="block w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white">
              {["Vinagrete + farofa","Só vinagrete","Só farofa","Cuscuz","Macaxeira","Sem acompanhamento"].map(v=><option key={v}>{v}</option>)}
            </select>
          </label>}
          <label className="mb-2 block text-sm font-medium text-slate-300">
            Observação do item
          </label>

          <textarea
            rows="4"
            value={observacao}
            onChange={(evento) =>
              aoAlterarObservacao(evento.target.value)
            }
            placeholder={exemploObservacao}
            maxLength={250}
            autoFocus
            className="w-full resize-none rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-orange-500"
          />

          {sugestoes.length > 0 && <div className="mt-3 flex flex-wrap gap-2">
            {sugestoes.map((sugestao) => (
              <button
                key={sugestao}
                type="button"
                onClick={() =>
                  aoAlterarObservacao([observacao.trim(), sugestao].filter(Boolean).join(", ").slice(0,250))
                }
                className="rounded-full border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-orange-500 hover:text-orange-300"
              >
                {sugestao}
              </button>
            ))}
          </div>}

          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={aoFechar}
              disabled={processando}
              className="rounded-xl border border-slate-700 px-4 py-3 font-semibold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={processando}
              className="rounded-xl bg-orange-600 px-4 py-3 font-semibold text-white transition hover:bg-orange-700 disabled:opacity-50"
            >
              {processando
                ? "Adicionando..."
                : "Adicionar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function formatarMoeda(valor) {
  return Number(valor ?? 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  })
}

function normalizarTexto(texto) {
  return String(texto ?? "")
    .trim()
    .toLowerCase()
}