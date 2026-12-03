import { useCallback, useEffect, useMemo, useState } from "react"
import { ChefHat, Flame, CookingPot, RefreshCw, CheckCircle2, XCircle, LogOut, Clock3 } from "lucide-react"
import { supabase } from "../../lib/supabase"
import { useAuth } from "../../hooks/useAuth"
import AlternarTema from "../../components/layout/AlternarTema"

const formatarHora = valor => new Date(valor).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
const opcoes = [
  { id: "churrasqueira", nome: "Churrasqueira", Icone: Flame },
  { id: "cozinha", nome: "Cozinha", Icone: CookingPot },
]
export default function KDSPage() {
  const { perfil, sair } = useAuth()
  const [setor, setSetor] = useState("churrasqueira")
  const [aba, setAba] = useState("pendente")
  const [pedidos, setPedidos] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [processando, setProcessando] = useState("")
  const [erro, setErro] = useState("")
  const [motivo, setMotivo] = useState("")
  const [cancelando, setCancelando] = useState(null)

  const atualizar = useCallback(async (mostrarLoading=false) => {
    if (mostrarLoading) setCarregando(true)
    const { data, error } = await supabase.rpc("kds_listar_por_comanda", { p_setor: setor })
    if (error) setErro(error.message || "Não foi possível carregar os pedidos")
    else { setPedidos(data ?? []); setErro("") }
    setCarregando(false)
  }, [setor])
  useEffect(() => {
    atualizar(true)
    const timer = window.setInterval(() => atualizar(), 12000)
    const aoFoco = () => atualizar()
    window.addEventListener("focus", aoFoco)
    return () => { window.clearInterval(timer); window.removeEventListener("focus", aoFoco) }
  }, [atualizar])

  const grupos = useMemo(() => {
    const mapa = new Map()
    for (const pedido of pedidos.filter(p => p.status === aba)) {
      // Duas comandas diferentes podem existir na mesma mesa.
      // Use o identificador real para não misturar clientes nem vendas de balcão.
      const chave = pedido.comanda_id || pedido.id
      if (!mapa.has(chave)) {
        mapa.set(chave, {
          chave,
          mesa: pedido.mesa_nome,
          cliente: pedido.cliente_nome,
          criadoEm: pedido.criado_em,
          itens: [],
        })
      }
      const grupo = mapa.get(chave)
      grupo.itens.push(pedido)
      if (new Date(pedido.criado_em) < new Date(grupo.criadoEm)) grupo.criadoEm = pedido.criado_em
    }
    return [...mapa.values()].sort((a,b) => new Date(a.criadoEm) - new Date(b.criadoEm))
  }, [pedidos,aba])
  async function mudarStatus(id, acao) {
    if (processando) return
    if (acao === "cancelado" && motivo.trim().length < 5) {
      setErro("Informe o motivo do cancelamento com pelo menos 5 caracteres")
      return
    }
    setProcessando(id)
    setErro("")
    const { error } = await supabase.rpc("kds_atualizar", {
      p_pedido_id:id, p_acao:acao, p_motivo: acao === "cancelado" ? motivo.trim() : null
    })
    if (error) setErro(error.message || "Não foi possível atualizar o pedido")
    else { setCancelando(null);setMotivo(""); await atualizar() }
    setProcessando("")
  }

  return <main className="min-h-screen bg-[#0b1018] px-3 py-4 text-white sm:px-6">
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div><p className="text-xs font-bold uppercase tracking-widest text-orange-400">Nova Espetaria Bar</p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-extrabold"><ChefHat size={26}/> KDS · Pedidos</h1>
          <p className="text-xs text-slate-400">{perfil?.nome || "Produção"} · Atualização automática</p></div>
        <div className="flex gap-2">
          <AlternarTema compacto />
          <button aria-label="Atualizar fila" onClick={()=>atualizar(true)} className="rounded-xl border border-slate-700 p-3"><RefreshCw size={20}/></button>
          <button aria-label="Sair" onClick={sair} className="rounded-xl border border-slate-700 p-3"><LogOut size={20}/></button>
        </div>
      </header>
      <nav aria-label="Setor de preparo" className="grid grid-cols-2 gap-2">
        {opcoes.map(({id,nome,Icone})=><button key={id} type="button" aria-pressed={setor===id}
          onClick={()=>{setSetor(id);setAba("pendente");setCancelando(null)}}
          className={`flex min-h-14 items-center justify-center gap-2 rounded-xl border px-2 font-bold ${setor===id?"border-orange-500 bg-orange-600":"border-slate-700 bg-slate-900 text-slate-300"}`}><Icone size={20}/>{nome}</button>)}
      </nav>
      <nav aria-label="Status dos pedidos" className="grid grid-cols-3 gap-2">
        {[["pendente","Na fila"],["entregue","Entregues"],["cancelado","Cancelados"]].map(([id,nome])=>
          <button key={id} type="button" onClick={()=>setAba(id)}
            aria-pressed={aba===id} className={`min-h-11 rounded-xl border px-2 text-sm font-bold ${aba===id?"border-orange-500 bg-orange-500/15 text-orange-300":"border-slate-700 bg-slate-900 text-slate-300"}`}>
            {nome} ({pedidos.filter(p=>p.status===id).length})
          </button>)}
      </nav>
      {erro && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/40 p-3 text-sm text-red-200">{erro}</div>}
      {carregando ? <p className="p-6 text-center text-slate-400">Carregando fila...</p> :
        grupos.length === 0 ? <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-slate-400">Nenhum pedido nesta situação.</div> :
        <section className="space-y-3">
          {grupos.map(grupo => <article key={grupo.chave} className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-lg">
            <header className="flex items-start justify-between gap-2 border-b border-slate-700 bg-slate-800/60 p-4">
              <div><h2 className="text-2xl font-bold">{grupo.mesa}</h2>
                <p className="text-sm text-slate-300">{grupo.cliente || "Cliente não informado"}</p>
                <p className="mt-1 text-xs text-slate-400">{grupo.itens.length} {grupo.itens.length === 1 ? "item" : "itens"} neste setor</p>
              </div>
              <span className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-xs text-slate-300"><Clock3 size={13}/>{formatarHora(grupo.criadoEm)}</span>
            </header>
            <div className="divide-y divide-slate-700">
              {grupo.itens.map(p => <div key={p.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-lg font-bold"><span className="text-orange-400">{p.quantidade}×</span> {p.produto_nome}</p>
                  <time dateTime={p.criado_em} className="shrink-0 text-xs text-slate-400">{formatarHora(p.criado_em)}</time>
                </div>
                {p.observacao && <p className="rounded-lg bg-amber-500/10 p-3 text-sm text-amber-200">Obs.: {p.observacao}</p>}
                {p.status === "cancelado" && <p className="text-sm text-red-300">Motivo: {p.motivo_cancelamento}</p>}
                {p.status === "pendente" && (cancelando === p.id ?
                  <div className="space-y-2">
                    <label htmlFor={`motivo-${p.id}`} className="text-sm font-semibold">Motivo do cancelamento deste item</label>
                    <textarea id={`motivo-${p.id}`} value={motivo} onChange={e=>setMotivo(e.target.value)}
                      rows={2} maxLength={500} placeholder="Ex.: faltou ingrediente" className="w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-white"/>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={()=>{setCancelando(null);setMotivo("")}} className="min-h-12 rounded-xl border border-slate-600">Voltar</button>
                      <button type="button" disabled={!!processando || motivo.trim().length<5}
                        onClick={()=>mudarStatus(p.id,"cancelado")} className="min-h-12 rounded-xl bg-red-700 font-bold disabled:opacity-50">Confirmar</button>
                    </div>
                  </div> :
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <button type="button" disabled={!!processando} onClick={()=>mudarStatus(p.id,"entregue")} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-bold disabled:opacity-50"><CheckCircle2 size={19}/> Entregue</button>
                    <button type="button" aria-label={`Cancelar ${p.produto_nome}`} disabled={!!processando}
                      onClick={()=>{setCancelando(p.id);setMotivo("")}} className="flex min-h-12 items-center justify-center rounded-xl border border-red-800 px-4 text-red-300"><XCircle size={21}/></button>
                  </div>)}
              </div>)}
            </div>
          </article>)}
        </section>}
      <p className="pb-6 text-center text-xs text-slate-500">Cancelar aqui registra a ocorrência na produção. Não altera automaticamente a cobrança da comanda.</p>
    </div>
  </main>
}
