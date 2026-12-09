import { useEffect, useRef, useState } from "react"
import { supabase } from "../lib/supabase"

export default function EntradaEstoque({ produtos = [], onSuccess }) {
  const [id, setId] = useState("")
  const [tipo, setTipo] = useState("unidade")
  const [quantidade, setQuantidade] = useState("1")
  const [fator, setFator] = useState("")
  const [motivo, setMotivo] = useState("")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState("")
  const [resultado, setResultado] = useState(null)
  const lock = useRef(false)
  const pendente = useRef(null)
  const chave = useRef(null)
  const [recuperada, setRecuperada] = useState(null)
  const [pronto, setPronto] = useState(false)
  useEffect(() => {
    let ativo = true
    async function recuperar() {
      try {
        const { data, error } = await supabase.auth.getUser()
        if (error || !data.user) throw error || new Error("Sessão indisponível")
        if (!ativo) return
        chave.current = "espetaria:entrada-pendente:v1:" + data.user.id
        const salvo = localStorage.getItem(chave.current)
        if (salvo) {
          const registro = JSON.parse(salvo)
          if (!registro.id || !registro.assinatura) throw new Error("Registro local inválido")
          pendente.current = registro
          setRecuperada(registro)
        }
        setPronto(true)
      } catch { if (ativo) setErro("Não foi possível recuperar a operação pendente. Verifique a sessão e o armazenamento do navegador.") }
    }
    recuperar()
    return () => { ativo = false }
  }, [])
  const elegiveis = produtos.filter(p => p.ativo && p.estoque_disponivel != null && !p.estoque_produto_base_id)
  const produto = elegiveis.find(p => p.id === id)
  const q = Number(quantidade)
  const f = tipo === "unidade" ? 1 : Number(fator)
  const total = q * f
  const valido = !!produto && Number.isInteger(q) && q > 0 && q <= 2147483647 && Number.isInteger(f) && f >= 1 && f <= 10000 && total + Number(produto.estoque_disponivel) <= 2147483647
  const campo = "w-full rounded-xl border border-slate-500/40 bg-transparent px-3 py-2"
  async function registrar(e) {
    e.preventDefault()
    if (!pronto || (!valido && !recuperada) || lock.current) return
    lock.current = true
    setSalvando(true)
    setErro("")
    setResultado(null)
    try {
      const payload = recuperada ? JSON.parse(recuperada.assinatura) : { p_produto_id: id, p_quantidade: q, p_fator: f, p_motivo: [tipo, motivo.trim()].filter(Boolean).join(" — ") }
      const assinatura = JSON.stringify(payload)
      const salvo = localStorage.getItem(chave.current)
      if (salvo) pendente.current = JSON.parse(salvo)
      if (pendente.current && pendente.current.assinatura !== assinatura) {
        setRecuperada(pendente.current)
        throw new Error("Resolva a operação anterior")
      }
      if (!pendente.current) pendente.current = { assinatura, id: crypto.randomUUID() }
      localStorage.setItem(chave.current, JSON.stringify(pendente.current))
      setRecuperada(pendente.current)
      const { data, error } = await supabase.rpc("registrar_entrada_estoque", { ...payload, p_requisicao_id: pendente.current.id })
      if (error) throw error
      localStorage.removeItem(chave.current)
      pendente.current = null
      setRecuperada(null)
      setResultado(data)
      setQuantidade("1")
      setMotivo("")
      try { await onSuccess?.() } catch { setErro("Entrada registrada. Atualize a lista para consultar o saldo.") }
    } catch (e) {
      console.error(e)
      setErro("Não foi possível confirmar a entrada. Consulte o saldo e o histórico antes de tentar novamente.")
    } finally {
      lock.current = false
      setSalvando(false)
    }
  }
  return (
    <form onSubmit={registrar} className="space-y-4 rounded-2xl border border-slate-500/30 p-4">
      <h3 className="text-xl font-bold">Entrada de mercadorias</h3>
      <fieldset disabled={salvando || !pronto || !!recuperada} className="space-y-3">
        <label className="block">Produto<select required className={campo} value={id} onChange={e => {setId(e.target.value); setResultado(null)}}><option value="">Selecione</option>{elegiveis.map(p => <option key={p.id} value={p.id}>{p.nome} — {p.estoque_disponivel} un.</option>)}</select></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>Embalagem<select className={campo} value={tipo} onChange={e => {setTipo(e.target.value); setFator("")}}><option value="unidade">Unidade</option><option value="fardo">Fardo</option><option value="caixa">Caixa</option></select></label>
          <label>Quantidade<input className={campo} type="number" min="1" max="2147483647" step="1" required value={quantidade} onChange={e => setQuantidade(e.target.value)}/></label>
          {tipo !== "unidade" && <label>Unidades por embalagem<input className={campo} type="number" min="1" max="10000" step="1" required value={fator} onChange={e => setFator(e.target.value)}/></label>}
        </div>
        <label className="block">Observação (opcional)<textarea className={campo} maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)}/></label>
      </fieldset>
      {recuperada && <p role="status">Existe uma entrada pendente de confirmação. Confirme novamente para recuperar o resultado sem duplicar a operação.</p>}
      {!recuperada && valido && <p>Saldo atual: {produto.estoque_disponivel} · Entrada: +{total} · Saldo previsto: {Number(produto.estoque_disponivel) + total}</p>}
      {erro && <p role="alert">{erro}</p>}
      {resultado && <p role="status">Entrada registrada: +{resultado.quantidade_fisica} unidades. Novo saldo: {resultado.saldo_posterior}.</p>}
      <button disabled={!pronto || (!valido && !recuperada) || salvando} className="rounded-xl bg-orange-600 px-4 py-3 font-semibold text-white disabled:opacity-50" type="submit">{salvando ? "Registrando..." : recuperada ? "Confirmar operação pendente" : "Confirmar entrada"}</button>
    </form>
  )
}
