import { useEffect, useRef, useState } from "react"
import {
  ArrowLeft, ArrowRight, Beer, Candy, ChefHat, Coffee, CupSoda, Flame, Hamburger,
  Martini, Search, Soup, Utensils,
} from "lucide-react"
import { supabase } from "../../lib/supabase"

const categoriaDepositoId = "0fecd1e1-4340-4417-873a-de8aaade05c2"
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

function normalizar(texto) {
  return texto.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "")
}

function acompanhaFarofaEVinagrete(produto) {
  const nome = normalizar(produto.nome)
  return !/\bpao\s+de\s+alho\b/.test(nome)
    && /\bespetinhos?\b/.test(`${normalizar(produto.categoria)} ${nome}`)
}

const iconesPorCategoria = [
  [/espet|churrasc|grelhad/, Flame],
  [/cervej|chopp|chope/, Beer],
  [/drinks?|coquete|vinho|doses?|destilad/, Martini],
  [/bebida|refriger|suco|agua/, CupSoda],
  [/cafe|\bchas?\b/, Coffee],
  [/hamburg|lanche|sanduich/, Hamburger],
  [/sobremesa|doce|sorvete/, Candy],
  [/caldo|sopa/, Soup],
  [/porco|petisc|entrada|acompanhamento/, ChefHat],
]

function CartaoCategoria({ nome, aoAbrir }) {
  const Icone = iconesPorCategoria.find(([padrao]) => padrao.test(normalizar(nome)))?.[1] ?? Utensils

  return (
    <button type="button" onClick={aoAbrir}
      className="group flex h-full w-full min-h-28 flex-col justify-between gap-3 rounded-2xl border border-stone-300 bg-white p-3 text-left shadow-sm transition-colors hover:border-amber-800 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-800 sm:p-4">
      <span className="flex items-start justify-between gap-2">
        <span className="grid size-10 place-items-center rounded-xl bg-amber-100 text-amber-950">
          <Icone size={21} aria-hidden="true" />
        </span>
        <ArrowRight size={17} aria-hidden="true" className="text-stone-500 group-hover:text-amber-900" />
      </span>
      <span className="wrap-anywhere text-sm font-bold text-stone-900 sm:text-base">{nome}</span>
    </button>
  )
}

function FotoProduto({ url }) {
  const [falhou, setFalhou] = useState(false)

  if (!url?.startsWith("https://") || falhou) return null

  return (
    <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
      width={96} height={96} onError={() => setFalhou(true)}
      className="size-20 shrink-0 rounded-xl bg-stone-100 object-cover sm:size-24" />
  )
}

export default function CardapioPublico() {
  const [produtos, setProdutos] = useState(null)
  const [erro, setErro] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [busca, setBusca] = useState("")
  const [categoriaId, setCategoriaId] = useState(null)
  const tituloRef = useRef(null)
  const categoriaAnteriorRef = useRef(null)

  useEffect(() => {
    if (categoriaId !== categoriaAnteriorRef.current) {
      tituloRef.current?.focus()
      categoriaAnteriorRef.current = categoriaId
    }
  }, [categoriaId])

  useEffect(() => {
    const consulta = new AbortController()

    function consultarCardapio(funcao) {
      return supabase.rpc(funcao)
        .neq("categoria_id", categoriaDepositoId)
        .abortSignal(consulta.signal)
    }

    async function atualizar() {
      try {
        let resultado = await consultarCardapio("listar_cardapio_publico_com_fotos")
        if (resultado.error?.code === "PGRST202" && !consulta.signal.aborted) {
          resultado = await consultarCardapio("listar_cardapio_publico")
        }
        if (consulta.signal.aborted) return
        if (resultado.error) throw resultado.error
        setProdutos(resultado.data)
        setErro(false)
      } catch {
        if (!consulta.signal.aborted) setErro(true)
      }
    }

    atualizar()
    const intervalo = window.setInterval(() => {
      if (document.visibilityState === "visible") atualizar()
    }, 30000)
    window.addEventListener("focus", atualizar)

    return () => {
      consulta.abort()
      window.clearInterval(intervalo)
      window.removeEventListener("focus", atualizar)
    }
  }, [tentativa])

  const categorias = new Map()
  for (const produto of produtos ?? []) {
    if (produto.categoria_id === categoriaDepositoId || normalizar(produto.categoria.trim()) === "deposito") continue
    if (!categorias.has(produto.categoria_id)) {
      categorias.set(produto.categoria_id, { nome: produto.categoria, itens: [] })
    }
    categorias.get(produto.categoria_id).itens.push(produto)
  }

  const categoria = categorias.get(categoriaId)
  const termo = normalizar(busca.trim())
  const itens = categoria?.itens.filter((produto) =>
    normalizar(`${produto.nome} ${produto.descricao ?? ""}`).includes(termo)
  ) ?? []

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      <header className="bg-stone-900 px-5 py-8 text-center text-white sm:py-12">
        <img src={`${import.meta.env.BASE_URL}logo-espetaria.webp`} alt="Nova Espetaria Bar"
          className="mx-auto h-32 w-32 rounded-full object-contain sm:h-40 sm:w-40" />
        <h1 className="mt-4 font-serif text-4xl font-bold sm:text-5xl">Cardápio</h1>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
        {erro ? (
          <div className="mt-6 rounded-xl border border-stone-300 bg-white p-5">
            <p role="alert">Não foi possível atualizar o cardápio.</p>
            <button type="button" className="mt-2 min-h-11 font-semibold text-amber-900 underline"
              onClick={() => { setErro(false); setTentativa(tentativa + 1) }}>Tentar novamente</button>
          </div>
        ) : produtos === null ? (
          <p className="mt-6" role="status">Carregando cardápio…</p>
        ) : categoriaId !== null ? (
          <section aria-labelledby="titulo-categoria">
            <button type="button" onClick={() => { setBusca(""); setCategoriaId(null) }}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 font-semibold text-amber-950 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-amber-800">
              <ArrowLeft size={18} aria-hidden="true" />
              Voltar
            </button>
            <h2 id="titulo-categoria" ref={tituloRef} tabIndex={-1} className="mt-5 font-serif text-3xl font-bold text-amber-950">
              {categoria?.nome ?? "Categoria"}
            </h2>
            {categoria && (
              <label className="relative mt-4 block">
                <span className="sr-only">Buscar nesta categoria</span>
                <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone-500" size={19} />
                <input type="search" value={busca} onChange={(evento) => setBusca(evento.target.value)}
                  placeholder="Buscar nesta categoria" className="min-h-12 w-full rounded-xl border border-stone-300 bg-white py-3 pr-4 pl-12 focus:outline-2 focus:outline-amber-800" />
              </label>
            )}
            {itens.length === 0 ? (
              <p className="mt-5" role="status">{termo && categoria ? "Nenhum item encontrado." : "Nenhum item disponível no momento."}</p>
            ) : (
              <ul className="mt-5 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
                {itens.map((produto) => (
                  <li key={produto.id} className="flex items-start gap-3 px-4 py-4 sm:gap-4 sm:px-6">
                    <FotoProduto key={produto.foto_url} url={produto.foto_url} />
                    <div className="min-w-0 flex-1 wrap-anywhere">
                      <h3 className="font-bold">{produto.nome}</h3>
                      {produto.descricao && <p className="mt-1 text-sm text-stone-600">{produto.descricao}</p>}
                      {acompanhaFarofaEVinagrete(produto) && (
                        <p className="mt-1 text-sm text-stone-600">Acompanha farofa e vinagrete.</p>
                      )}
                    </div>
                    <span className="shrink-0 font-bold text-amber-900">{moeda.format(produto.preco)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : categorias.size === 0 ? (
          <p role="status">Nenhum item disponível no momento.</p>
        ) : (
          <section aria-labelledby="categorias-cardapio">
            <h2 id="categorias-cardapio" ref={tituloRef} tabIndex={-1} className="mb-3 font-serif text-2xl font-bold text-amber-950">Categorias</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from(categorias, ([id, categoria]) => (
                <li key={id}><CartaoCategoria nome={categoria.nome} aoAbrir={() => setCategoriaId(id)} /></li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}
