import { useEffect, useState } from "react"
import { Search } from "lucide-react"
import { supabase } from "../../lib/supabase"

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

function normalizar(texto) {
  return texto.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "")
}

export default function CardapioPublico() {
  const [produtos, setProdutos] = useState(null)
  const [erro, setErro] = useState(false)
  const [tentativa, setTentativa] = useState(0)
  const [busca, setBusca] = useState("")

  useEffect(() => {
    const consulta = new AbortController()

    async function atualizar() {
      try {
        const { data, error } = await supabase.rpc("listar_cardapio_publico").abortSignal(consulta.signal)
        if (consulta.signal.aborted) return
        if (error) throw error
        setProdutos(data)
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

  const termo = normalizar(busca.trim())
  const categorias = new Map()
  for (const produto of produtos ?? []) {
    if (!normalizar(`${produto.nome} ${produto.descricao ?? ""} ${produto.categoria}`).includes(termo)) continue
    if (!categorias.has(produto.categoria_id)) {
      categorias.set(produto.categoria_id, { nome: produto.categoria, itens: [] })
    }
    categorias.get(produto.categoria_id).itens.push(produto)
  }

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      <header className="bg-stone-900 px-5 py-8 text-center text-white sm:py-12">
        <img src={`${import.meta.env.BASE_URL}logo-espetaria.webp`} alt="Nova Espetaria Bar"
          className="mx-auto h-32 w-32 rounded-full object-contain sm:h-40 sm:w-40" />
        <h1 className="mt-4 font-serif text-4xl font-bold sm:text-5xl">Cardápio</h1>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-10">
        <label className="relative block">
          <span className="sr-only">Buscar no cardápio</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-stone-500" size={19} />
          <input type="search" value={busca} onChange={(evento) => setBusca(evento.target.value)}
            placeholder="Buscar no cardápio" className="min-h-12 w-full rounded-xl border border-stone-300 bg-white py-3 pr-4 pl-12 focus:outline-2 focus:outline-amber-800" />
        </label>

        {erro ? (
          <div className="mt-6 rounded-xl border border-stone-300 bg-white p-5">
            <p role="alert">Não foi possível atualizar o cardápio.</p>
            <button type="button" className="mt-2 min-h-11 font-semibold text-amber-900 underline"
              onClick={() => { setErro(false); setTentativa(tentativa + 1) }}>Tentar novamente</button>
          </div>
        ) : produtos === null ? (
          <p className="mt-6" role="status">Carregando cardápio…</p>
        ) : categorias.size === 0 ? (
          <p className="mt-6" role="status">{termo ? "Nenhum item encontrado." : "Nenhum item disponível no momento."}</p>
        ) : (
          <div className="mt-8 space-y-9">
            {Array.from(categorias, ([id, categoria]) => (
              <section key={id} aria-labelledby={`categoria-${id}`}>
                <h2 id={`categoria-${id}`} className="mb-3 font-serif text-2xl font-bold text-amber-950">{categoria.nome}</h2>
                <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
                  {categoria.itens.map((produto) => (
                    <li key={produto.id} className="flex items-start justify-between gap-4 px-4 py-4 sm:px-6">
                      <div className="min-w-0">
                        <h3 className="font-bold">{produto.nome}</h3>
                        {produto.descricao && <p className="mt-1 text-sm text-stone-600">{produto.descricao}</p>}
                      </div>
                      <span className="shrink-0 font-bold text-amber-900">{moeda.format(produto.preco)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
