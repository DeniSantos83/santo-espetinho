import { useEffect, useMemo, useState } from "react"
import {
  CirclePlus,
  Pencil,
  Trash2,
  X,
  Power,
  MoreVertical,
  CheckCircle2,
  Ban,
  RefreshCw,
  Search,
  Utensils,
} from "lucide-react"
import { supabase } from "../../lib/supabase"

const FORMULARIO_INICIAL = {
  nome: "",
  categoria_id: "",
  setor_preparo: "nenhum",
  preco: "",
  descricao: "",
  foto_url: "",
  ativo: true,
  disponivel: true,
  porcao_extra: false,
  controlar_estoque: false,
  estoque_disponivel: "",
  estoque_minimo: "5",
  escolher_ponto: false,
  escolher_acompanhamento: false,
}

export default function ProdutosPage() {
  const [produtos, setProdutos] = useState([])
  const [categorias, setCategorias] = useState([])
  const [formulario, setFormulario] = useState(FORMULARIO_INICIAL)
  const [produtoEditando, setProdutoEditando] = useState(null)

  const [modalAberto, setModalAberto] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)

  const [busca, setBusca] = useState("")
  const [filtroCategoria, setFiltroCategoria] = useState("todas")
  const [filtroSituacao, setFiltroSituacao] = useState("todos")
  const [alterandoDisponibilidadeId, setAlterandoDisponibilidadeId] = useState(null)
  const [erro, setErro] = useState("")
  const [mensagem, setMensagem] = useState("")

  useEffect(() => {
    carregarDados()
  }, [])

  async function carregarDados() {
    setCarregando(true)
    setErro("")

    const [resultadoProdutos, resultadoCategorias] = await Promise.all([
      supabase
        .from("produtos")
        .select(`
          *,
          categorias (
            id,
            nome
          )
        `)
        .order("nome", { ascending: true }),

      supabase
        .from("categorias")
        .select("*")
        .eq("ativa", true)
        .order("nome", { ascending: true }),
    ])

    if (resultadoProdutos.error) {
      console.error(resultadoProdutos.error)
      setErro("Não foi possível carregar os produtos.")
      setProdutos([])
    } else {
      setProdutos(resultadoProdutos.data ?? [])
    }

    if (resultadoCategorias.error) {
      console.error(resultadoCategorias.error)
      setErro("Não foi possível carregar as categorias.")
      setCategorias([])
    } else {
      setCategorias(resultadoCategorias.data ?? [])
    }

    setCarregando(false)
  }

  function abrirCadastro() {
    setProdutoEditando(null)

    setFormulario({
      ...FORMULARIO_INICIAL,
      categoria_id: categorias[0]?.id ?? "",
    })

    setErro("")
    setMensagem("")
    setModalAberto(true)
  }

  function abrirEdicao(produto) {
    setProdutoEditando(produto)

    setFormulario({
      cooler: !!produto.cooler_ids,
      cerveja: produto.cooler_ids?.[0],
      agua: produto.cooler_ids?.[1],
      refrigerante: produto.cooler_ids?.[2],
      nome: produto.nome ?? "",
      categoria_id: produto.categoria_id ?? "",
      setor_preparo: produto.setor_preparo ?? "nenhum",
      preco: formatarValorParaCampo(produto.preco),
      descricao: produto.descricao ?? "",
      foto_url: produto.foto_url ?? "",
      ativo: produto.ativo ?? true,
      disponivel: produto.disponivel ?? true,
      porcao_extra: produto.porcao_extra ?? false,
      controlar_estoque: produto.estoque_disponivel != null,
      estoque_disponivel: String(produto.estoque_disponivel ?? ""),
      estoque_minimo: String(produto.estoque_minimo ?? 5),
      escolher_ponto: produto.escolher_ponto ?? false,
      escolher_acompanhamento: produto.escolher_acompanhamento ?? false,
    })

    setErro("")
    setMensagem("")
    setModalAberto(true)
  }

  function fecharModal() {
    if (salvando) return

    setModalAberto(false)
    setProdutoEditando(null)
    setFormulario(FORMULARIO_INICIAL)
    setErro("")
  }

  function atualizarCampo(evento) {
    const { name, value, type, checked } = evento.target

    setFormulario((anterior) => ({
      ...anterior,
      ...(name === "cooler" && checked ? { controlar_estoque: false } : {}),
      [name]: type === "checkbox" ? checked : value,
    }))
  }

  async function salvarProduto(evento) {
    evento.preventDefault()
    setErro("")
    setMensagem("")

    const nome = formulario.nome.trim()
    const preco = converterValorParaNumero(formulario.preco)
    const fotoUrl = formulario.foto_url.trim()

    if (!nome) {
      setErro("Informe o nome do produto.")
      return
    }

    if (!formulario.categoria_id) {
      setErro("Selecione uma categoria.")
      return
    }

    if (!Number.isFinite(preco) || preco < 0) {
      setErro("Informe um preço válido.")
      return
    }

    if (fotoUrl) {
      try {
        if (new URL(fotoUrl).protocol !== "https:" || !/^https:\/\/\S+$/.test(fotoUrl)) throw new Error()
      } catch {
        setErro("Informe um link público para a foto que comece com https://.")
        return
      }
    }

    const bebidas = [formulario.cerveja, formulario.agua, formulario.refrigerante]
    if (formulario.cooler && (bebidas.some(id => !id) || new Set(bebidas).size !== 3)) {
      setErro("Escolha três bebidas diferentes para o cooler.")
      return
    }
    const saldo = Number(formulario.estoque_disponivel)
    const minimo = Number(formulario.estoque_minimo)
    if (categorias.some(c => c.id === formulario.categoria_id && /^(bebidas|espetinhos|depósito)$/i.test(c.nome.trim())) && formulario.controlar_estoque && (formulario.estoque_disponivel === "" || !Number.isInteger(saldo) || saldo < 0 || saldo > 2147483647 || formulario.estoque_minimo === "" || !Number.isInteger(minimo) || minimo < 0 || minimo > 2147483647)) {
      setErro("Informe quantidades inteiras válidas para o estoque.")
      return
    }
    setSalvando(true)

    const dadosProduto = {
      cooler_ids: formulario.cooler ? bebidas : null,
      nome,
      categoria_id: formulario.categoria_id,
      setor_preparo: formulario.setor_preparo,
      preco,
      descricao: formulario.descricao.trim() || null,
      ...(fotoUrl || produtoEditando?.foto_url ? { foto_url: fotoUrl || null } : {}),
      ativo: formulario.ativo,
      disponivel: formulario.disponivel,
      porcao_extra: formulario.porcao_extra,
      ...(categorias.some(c => c.id === formulario.categoria_id && /^(bebidas|espetinhos|depósito)$/i.test(c.nome.trim())) && formulario.controlar_estoque ? { estoque_minimo: minimo, ...(!produtoEditando || produtoEditando.estoque_disponivel == null || saldo !== Number(produtoEditando.estoque_disponivel) ? { estoque_disponivel: saldo } : {}) } : produtoEditando?.estoque_disponivel != null ? { estoque_disponivel: null } : {}),
      escolher_ponto: !formulario.porcao_extra && formulario.escolher_ponto,
      escolher_acompanhamento: !formulario.porcao_extra && formulario.escolher_acompanhamento,
    }

    let resultado

    if (produtoEditando) {
      resultado = await supabase
        .from("produtos")
        .update(dadosProduto)
        .eq("id", produtoEditando.id)
        .select()
        .single()
    } else {
      resultado = await supabase
        .from("produtos")
        .insert(dadosProduto)
        .select()
        .single()
    }

    if (resultado.error) {
      console.error(resultado.error)
      setErro(resultado.error.code === "PGRST204" && fotoUrl
        ? "O campo de foto ainda precisa ser ativado no Supabase."
        : "Não foi possível salvar o produto.")
      setSalvando(false)
      return
    }

    const estavaEditando = Boolean(produtoEditando)

    setModalAberto(false)
    setProdutoEditando(null)
    setFormulario(FORMULARIO_INICIAL)

    setMensagem(
      estavaEditando
        ? "Produto atualizado com sucesso."
        : "Produto cadastrado com sucesso."
    )

    await carregarDados()
    setSalvando(false)
  }

  async function alternarDisponibilidade(produto) {
    if (!produto.ativo || alterandoDisponibilidadeId) return

    setErro("")
    setMensagem("")
    const proximaDisponibilidade = produto.disponivel === false
    setAlterandoDisponibilidadeId(produto.id)

    try {
      const { data, error } = await supabase.rpc("definir_disponibilidade_produto", {
        p_id: produto.id,
        p_disponivel: proximaDisponibilidade,
      })
      if (error || data !== true) throw error ?? new Error("Operação não confirmada")

      // Atualiza apenas a linha modificada, sem recarregar a tabela inteira.
      setProdutos(anteriores => anteriores.map(item =>
        item.id === produto.id ? { ...item, disponivel: proximaDisponibilidade } : item
      ))
      setMensagem(`${produto.nome}: ${proximaDisponibilidade ? "disponível para pedidos" : "indisponível para novos pedidos"}.`)
    } catch (falha) {
      console.error("Erro ao mudar disponibilidade:", falha)
      setErro(`Não foi possível alterar a disponibilidade de ${produto.nome}. Tente novamente.`)
    } finally {
      setAlterandoDisponibilidadeId(null)
    }
  }

  async function alternarAtivacao(produto) {
    setErro("")
    setMensagem("")

    const novoEstado = !produto.ativo

    const { error } = await supabase
      .from("produtos")
      .update({ ativo: novoEstado })
      .eq("id", produto.id)

    if (error) {
      console.error(error)
      setErro("Não foi possível alterar o produto.")
      return
    }

    setMensagem(
      novoEstado
        ? `${produto.nome} foi ativado.`
        : `${produto.nome} foi desativado.`
    )

    await carregarDados()
  }

  async function excluirProduto(produto) {
    setErro("")
    setMensagem("")

    const confirmado = window.confirm(
      `Deseja realmente excluir o produto “${produto.nome}”?`
    )

    if (!confirmado) return

    const { error } = await supabase
      .from("produtos")
      .delete()
      .eq("id", produto.id)

    if (error) {
      console.error(error)

      if (error.code === "23503") {
        setErro(
          "Este produto já possui pedidos registrados. Desative-o em vez de excluir."
        )
      } else {
        setErro("Não foi possível excluir o produto.")
      }

      return
    }

    setMensagem("Produto excluído com sucesso.")
    await carregarDados()
  }

  const produtosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()

    return produtos.filter((produto) => {
      const correspondeBusca =
        !termo ||
        produto.nome.toLowerCase().includes(termo) ||
        produto.descricao?.toLowerCase().includes(termo)

      const correspondeCategoria =
        filtroCategoria === "todas" ||
        produto.categoria_id === filtroCategoria

      const correspondeSituacao =
        filtroSituacao === "todos" ||
        (filtroSituacao === "disponiveis" && produto.ativo && produto.disponivel !== false) ||
        (filtroSituacao === "indisponiveis" && produto.ativo && produto.disponivel === false) ||
        (filtroSituacao === "inativos" && !produto.ativo)

      return correspondeBusca && correspondeCategoria && correspondeSituacao
    })
  }, [produtos, busca, filtroCategoria, filtroSituacao])

  const quantidadeDisponiveis = produtos.filter(produto => produto.ativo && produto.disponivel !== false).length
  const quantidadeIndisponiveis = produtos.filter(produto => produto.ativo && produto.disponivel === false).length
  const quantidadeInativos = produtos.filter(produto => !produto.ativo).length

  return (
    <section className="space-y-0 pb-8 [font-family:inherit]">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-400">Cardápio e vendas</p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight text-white">Produtos</h2>
          <p className="mt-1 text-sm text-slate-400">
            Controle o que pode ser pedido agora. Cadastros e exclusões ficam em ações separadas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={carregarDados}
            disabled={carregando}
            className="flex items-center gap-2 min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 disabled:opacity-50"
          >
            <RefreshCw
              size={18}
              className={carregando ? "animate-spin" : ""}
            />
            Atualizar
          </button>

          <button
            type="button"
            onClick={abrirCadastro}
            disabled={categorias.length === 0}
            className="flex items-center gap-2 min-h-11 rounded-xl bg-orange-600 px-4 py-3 font-semibold text-white shadow-sm shadow-orange-950/30 transition hover:bg-orange-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CirclePlus size={20} />
            Novo produto
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <CardResumo titulo="Disponíveis para pedido" valor={quantidadeDisponiveis} destaque="text-emerald-300" />
        <CardResumo titulo="Indisponíveis temporariamente" valor={quantidadeIndisponiveis} destaque="text-amber-300" />
        <CardResumo titulo="Cadastros desativados" valor={quantidadeInativos} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 md:grid-cols-[minmax(0,1fr)_230px_220px]">
        <div className="relative">
          <Search
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
          />

          <input
            type="search"
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            placeholder="Buscar produto..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 pl-11 pr-4 text-white outline-none placeholder:text-slate-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
          />
        </div>

        <select
          value={filtroCategoria}
          onChange={(evento) => setFiltroCategoria(evento.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
        >
          <option value="todas">Todas as categorias</option>

          {categorias.map((categoria) => (
            <option key={categoria.id} value={categoria.id}>
              {categoria.nome}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por disponibilidade"
          value={filtroSituacao}
          onChange={(evento) => setFiltroSituacao(evento.target.value)}
          className="min-h-12 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-orange-500"
        >
          <option value="todos">Todas as situações</option>
          <option value="disponiveis">Disponíveis</option>
          <option value="indisponiveis">Indisponíveis</option>
          <option value="inativos">Cadastros desativados</option>
        </select>
      </div>

      {erro && (
        <div className="mt-5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {erro}
        </div>
      )}

      {mensagem && (
        <div className="mt-5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          {mensagem}
        </div>
      )}

      <p role="status" className="mt-3 text-sm text-slate-400">
        Exibindo {produtosFiltrados.length} de {produtos.length} produtos
      </p>
      <p className="mt-1 text-xs text-slate-500">Indisponibilizar impede novos pedidos, sem excluir o cadastro ou apagar o histórico de vendas.</p>

      {carregando ? (
        <div className="mt-6 flex min-h-48 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 text-slate-400">
          <RefreshCw className="mr-2 animate-spin" size={20} />
          Carregando produtos...
        </div>
      ) : produtosFiltrados.length === 0 ? (
        <div className="mt-6 flex min-h-60 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900 p-6 text-center">
          <Utensils size={42} className="text-slate-500" />

          <h3 className="mt-4 text-lg font-bold text-white">
            Nenhum produto encontrado
          </h3>

          <p className="mt-1 text-sm text-slate-400">
            Cadastre um produto ou altere os filtros da pesquisa.
          </p>
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900">
          <div className="divide-y divide-slate-800">
            {produtosFiltrados.map(produto => {
              const disponivel = produto.disponivel !== false
              const alterando = alterandoDisponibilidadeId === produto.id
              return (
                <div key={produto.id} className="grid gap-3 px-4 py-4 transition-colors hover:bg-slate-800/40 md:grid-cols-[minmax(0,1fr)_135px_245px_170px] md:items-center md:gap-4 md:px-5">
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{produto.nome}</p>
                    {produto.descricao && <p className="mt-1 text-xs text-slate-400">{produto.descricao}</p>}
                    <p className="mt-1 text-xs text-slate-500">{produto.categorias?.nome ?? "Sem categoria"}</p>
                  </div>

                  <strong className="text-emerald-300">{formatarMoeda(produto.preco)}</strong>
                   {produto.estoque_disponivel != null && <span className={produto.estoque_disponivel <= produto.estoque_minimo ? "text-amber-400 text-xs" : "text-slate-400 text-xs"}>Estoque: {produto.estoque_disponivel === 0 ? "Esgotado" : produto.estoque_disponivel + " un."}</span>}

                  <div className="min-w-0">
                    {!produto.ativo ? (
                      <div className="space-y-1">
                        <span className="inline-flex rounded-lg bg-slate-700 px-3 py-2 text-sm font-semibold text-slate-200">Cadastro desativado</span>
                        <p className="text-xs text-slate-500">Reative em Mais ações.</p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={disponivel}
                        aria-label={`${produto.nome}: ${disponivel ? "disponível" : "indisponível"}. Alterar disponibilidade`}
                        onClick={() => alternarDisponibilidade(produto)}
                        disabled={Boolean(alterandoDisponibilidadeId)}
                        className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition-colors disabled:cursor-wait disabled:opacity-60 ${disponivel
                          ? "border-emerald-600/50 bg-emerald-600/15 text-emerald-300 hover:bg-emerald-600/25"
                          : "border-amber-500/60 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"}`}
                      >
                        <span className="flex items-center gap-2">
                          {alterando ? <RefreshCw size={17} className="animate-spin" /> : disponivel ? <CheckCircle2 size={18} /> : <Ban size={18} />}
                          {alterando ? "Salvando..." : disponivel ? "Disponível" : "Indisponível"}
                        </span>
                        <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${disponivel ? "bg-emerald-500" : "bg-slate-600"}`}>
                          <span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition-all ${disponivel ? "left-6" : "left-1"}`} />
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 md:justify-end">
                    <button
                      type="button"
                      onClick={() => abrirEdicao(produto)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-slate-700"
                    >
                      <Pencil size={16} /> Editar
                    </button>
                    <details className="relative group">
                      <summary aria-label={`Mais ações para ${produto.nome}`}
                        className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1 rounded-lg border border-slate-700 px-3 text-slate-300 transition hover:bg-slate-700">
                        <MoreVertical size={18} /><span className="text-xs">Mais</span>
                      </summary>
                      <div className="mt-2 flex flex-col gap-1 rounded-xl border border-slate-700 bg-slate-950 p-2 md:absolute md:right-0 md:top-full md:z-20 md:w-56 md:shadow-2xl">
                        <button type="button" onClick={() => alternarAtivacao(produto)}
                          className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-left text-sm text-slate-200 hover:bg-slate-800">
                          <Power size={16} /> {produto.ativo ? "Desativar cadastro" : "Reativar cadastro"}
                        </button>
                        <button type="button" onClick={() => excluirProduto(produto)}
                          className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-left text-sm text-red-300 hover:bg-red-500/10">
                          <Trash2 size={16} /> Excluir cadastro
                        </button>
                      </div>
                    </details>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {modalAberto && (
        <ModalProduto
          produtos={produtos}
          formulario={formulario}
          categorias={categorias}
          produtoEditando={produtoEditando}
          salvando={salvando}
          erro={erro}
          aoAtualizarCampo={atualizarCampo}
          aoSalvar={salvarProduto}
          aoFechar={fecharModal}
        />
      )}
    </section>
  )
}

function CardResumo({ titulo, valor, destaque = "text-white" }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-sm shadow-black/10">
      <p className="text-sm text-slate-400">{titulo}</p>
      <p className={`mt-2 text-3xl font-bold ${destaque}`}>{valor}</p>
    </div>
  )
}

function ModalProduto({
  produtos,
  formulario,
  categorias,
  produtoEditando,
  salvando,
  erro,
  aoAtualizarCampo,
  aoSalvar,
  aoFechar,
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h3 className="text-xl font-bold text-white">
              {produtoEditando ? "Editar produto" : "Cadastrar produto"}
            </h3>

            <p className="mt-1 text-sm text-slate-400">
              Informe os dados do item vendido.
            </p>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X size={22} />
          </button>
        </div>

        <form onSubmit={aoSalvar} className="space-y-5 p-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-300">
              Nome do produto *
            </label>

            <input
              name="nome"
              type="text"
              maxLength={120}
              value={formulario.nome}
              onChange={aoAtualizarCampo}
              placeholder="Ex.: Espetinho de carne"
              required
              autoFocus
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Categoria *
              </label>

              <select
                name="categoria_id"
                value={formulario.categoria_id}
                onChange={aoAtualizarCampo}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
              >
                <option value="">Selecione</option>

                {categorias.map((categoria) => (
                  <option key={categoria.id} value={categoria.id}>
                    {categoria.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Preço *
              </label>

              <input
                name="preco"
                type="text"
                inputMode="decimal"
                value={formulario.preco}
                onChange={aoAtualizarCampo}
                placeholder="Ex.: 8,00"
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="setor-preparo" className="mb-2 block text-sm font-medium text-slate-300">Destino de preparo (KDS)</label>
            <select id="setor-preparo" name="setor_preparo" value={formulario.setor_preparo}
              onChange={aoAtualizarCampo}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white">
              <option value="nenhum">Sem preparo (bebidas/prontos)</option>
              <option value="churrasqueira">Churrasqueira</option>
              <option value="cozinha">Cozinha</option>
            </select>
            <p className="mt-1 text-xs text-slate-400">Os pedidos novos aparecerão somente no setor escolhido.</p>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-300">
              Descrição
            </label>

            <textarea
              name="descricao"
              rows="3"
              maxLength={300}
              value={formulario.descricao}
              onChange={aoAtualizarCampo}
              placeholder="Informações opcionais sobre o produto"
              className="w-full resize-none rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
            />
          </div>

          <div>
            <label htmlFor="foto-produto" className="mb-2 block text-sm font-medium text-slate-300">Foto do produto (opcional)</label>
            <input id="foto-produto" type="url" name="foto_url" value={formulario.foto_url}
              onChange={aoAtualizarCampo} maxLength={2048} placeholder="https://..."
              aria-describedby="ajuda-foto-produto"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none placeholder:text-slate-500 focus:border-orange-500/50" />
            <p id="ajuda-foto-produto" className="mt-1 text-xs text-slate-400">Cole o link direto de uma imagem pública para exibi-la no cardápio.</p>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-4 py-3">
            <div>
              <p className="font-medium text-white">Produto ativo</p>
              <p className="mt-1 text-xs text-slate-400">
                Produtos inativos não aparecerão para os garçons.
              </p>
            </div>

            <input
              name="ativo"
              type="checkbox"
              checked={formulario.ativo}
              onChange={aoAtualizarCampo}
              className="h-5 w-5 accent-orange-600"
            />
          </label>

          <fieldset className="space-y-3 rounded-xl border border-slate-700 p-4">
            <legend className="px-2 font-semibold text-white">Personalização do pedido</legend>
            <div className="space-y-3 rounded-xl border border-slate-700 p-3">
              <label className="flex gap-3 text-slate-200">
                <input type="checkbox" name="cooler" checked={!!formulario.cooler} onChange={aoAtualizarCampo}/>
                Cooler com devolução
              </label>
              {formulario.cooler && (
                <div className="space-y-2 text-sm text-slate-300">
                  <p>O preço do produto será o limite do cooler. Escolha bebidas com controle de estoque.</p>
                  {[["cerveja", "6 cervejas"], ["agua", "2 águas"], ["refrigerante", "2 refrigerantes"]].map(([campo, titulo]) => (
                    <label key={campo} className="block">{titulo}
                      <select required name={campo} value={formulario[campo] || ""} onChange={aoAtualizarCampo}
                        className="block w-full rounded-lg border border-slate-700 bg-slate-950 p-2">
                        <option value="">Selecione a bebida</option>
                        {produtos.filter(p => p.ativo && p.estoque_disponivel != null && p.id !== produtoEditando?.id)
                          .map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              {!formulario.cooler && categorias.some(c => c.id === formulario.categoria_id && /^(bebidas|espetinhos|depósito)$/i.test(c.nome.trim())) && <label className="flex items-center gap-3 text-slate-200"><input type="checkbox" name="controlar_estoque" checked={formulario.controlar_estoque} onChange={aoAtualizarCampo}/> Controlar estoque</label>}
              {!formulario.cooler && categorias.some(c => c.id === formulario.categoria_id && /^(bebidas|espetinhos|depósito)$/i.test(c.nome.trim())) && formulario.controlar_estoque && <><label className="block text-sm text-slate-300">Quantidade disponível<input className="block w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white" type="number" min="0" step="1" required name="estoque_disponivel" value={formulario.estoque_disponivel} onChange={aoAtualizarCampo}/></label><label className="block text-sm text-slate-300">Estoque mínimo<input className="block w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-white" type="number" min="0" step="1" required name="estoque_minimo" value={formulario.estoque_minimo} onChange={aoAtualizarCampo}/></label></>}
            </div>
            <label className="flex items-center gap-3 text-slate-200"><input type="checkbox" name="porcao_extra" checked={formulario.porcao_extra} onChange={aoAtualizarCampo} className="h-5 w-5 accent-orange-600"/> Porção extra (vendida separadamente pelo preço cadastrado)</label>
            <label className="flex items-center gap-3 text-slate-200"><input type="checkbox" name="escolher_ponto" disabled={formulario.porcao_extra} checked={!formulario.porcao_extra && formulario.escolher_ponto} onChange={aoAtualizarCampo} className="h-5 w-5 accent-orange-600"/> Solicitar ponto da carne (somente carnes adequadas)</label>
            <label className="flex items-center gap-3 text-slate-200"><input type="checkbox" name="escolher_acompanhamento" disabled={formulario.porcao_extra} checked={!formulario.porcao_extra && formulario.escolher_acompanhamento} onChange={aoAtualizarCampo} className="h-5 w-5 accent-orange-600"/> Solicitar acompanhamento incluso</label>
          </fieldset>
          {erro && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              {erro}
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-800 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={aoFechar}
              disabled={salvando}
              className="rounded-xl border border-slate-700 px-5 py-3 font-semibold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={salvando}
              className="min-h-11 rounded-xl bg-orange-600 px-5 py-3 font-semibold text-white shadow-sm shadow-orange-950/30 transition hover:bg-orange-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 disabled:opacity-60"
            >
              {salvando
                ? "Salvando..."
                : produtoEditando
                  ? "Salvar alterações"
                  : "Cadastrar produto"}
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

function converterValorParaNumero(valor) {
  const texto = String(valor ?? "").trim()

  if (!texto) return Number.NaN

  const normalizado = texto.includes(",")
    ? texto.replace(/\./g, "").replace(",", ".")
    : texto

  return Number(normalizado)
}

function formatarValorParaCampo(valor) {
  return Number(valor ?? 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}