import { useState } from "react"
import { supabase } from "../../lib/supabase"

const botao = "min-h-11 rounded-xl px-4 py-2 font-bold text-white disabled:opacity-50"
const estados = {
  fila: "Na fila", processando: "Aguardando confirmação da central",
  windows: "Enviado ao Windows", falha: "Falha na impressão",
  expirado: "Expirou sem envio", manual: "Entregue manualmente",
}

export function CentralImpressao() {
  const [codigo, setCodigo] = useState("")
  async function parear() {
    if (!window.confirm("Conectar a central neste turno? O código anterior perderá a validade.")) return
    const { data, error } = await supabase.rpc("parear_pos")
    if (error) return window.alert(error.message)
    setCodigo(data)
  }
  return <details className="relative text-sm text-white">
    <summary className={botao + " cursor-pointer border border-slate-600"}>Impressoras</summary>
    <div className="mt-2 max-w-xs space-y-3 rounded-xl bg-slate-800 p-4">
      <a href={import.meta.env.BASE_URL + "downloads/Central-Windows.zip"} download
        className={botao + " flex items-center justify-center bg-emerald-700 text-center hover:bg-emerald-600"}>
        Baixar Central de Impressão
      </a>
      <p>Windows 64 bits · ZIP de 2,5 MB. Extraia os arquivos e abra Central-Espetaria.exe.</p>
      <p>Após o teste da impressora, gere o código e cole no programa. Mantenha a janela aberta. O código vale por 16 horas. Não compartilhe.</p>
      {codigo && <code className="block select-all break-all bg-slate-950 p-2">{codigo}</code>}
      {codigo && <button type="button" className={botao+" bg-orange-600"} onClick={async()=>{
        try { await navigator.clipboard.writeText(codigo); setCodigo("") }
        catch { window.alert("Selecione e copie o código acima.") }
      }}>Copiar e ocultar</button>}
      <button type="button" onClick={parear} className={botao+" bg-slate-700"}>Gerar código</button>
    </div>
  </details>
}

export function EnviarPedido({ id, bloqueado }) {
  const [aberto, abrir] = useState(false)
  const [dados, definir] = useState(null)
  const [ocupado, aguardar] = useState(false)
  const [aviso, informar] = useState("")
  const [manual, confirmar] = useState(false)
  async function consultar(parametros = {}) {
    abrir(true)
    aguardar(true)
    informar("")
    confirmar(false)
    try {
      const {data,error} = await supabase.rpc("pedido_pos",{p_comanda:id,...parametros})
      if (error) throw error
      definir(data)
      if (parametros.p_confirmar || parametros.p_reimprimir) informar("Registrado. Confira a situação abaixo.")
    } catch (e) {
      definir(null)
      informar(e.code === "P0001" ? e.message : "Sem confirmação. Atualize e confira o histórico antes de tentar novamente.")
    } finally { aguardar(false) }
  }
  const grupos = dados?.grupos || []
  const offline = grupos.filter(g=>!g.online).map(g=>g.setor)
  return <>
    <button type="button" disabled={bloqueado} onClick={()=>consultar()}
      className={botao+" mt-2 w-full bg-emerald-700"}>Enviar pedido</button>
    {aberto && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3">
      <section role="dialog" aria-label="Enviar pedido" className="max-h-[92dvh] w-full max-w-md space-y-3 overflow-auto rounded-2xl bg-slate-900 p-5 text-sm text-white">
        <h3 className="text-xl font-bold">Enviar pedido</h3>
        {ocupado && <p>Consultando a central…</p>}
        {aviso && <p role="status" className="text-amber-300">{aviso}</p>}
        {dados && !grupos.length && <p>Nenhum item novo da churrasqueira ou cozinha.</p>}
        {grupos.map(g=><div key={g.setor} className="rounded-xl bg-slate-800 p-3">
          <strong className="uppercase">{g.setor}</strong>
          <p className={g.online ? "text-green-300" : "text-amber-300"}>{g.online ? "Central conectada" : "Sem impressora conectada"}</p>
          {g.itens.map(i=><p key={i.id} className="mt-2 break-words">{i.quantidade}× {i.nome} {i.obs && <small>• {i.obs}</small>}</p>)}
        </div>)}
        {!!offline.length && <label className="flex gap-2 text-amber-200">
          <input type="checkbox" checked={manual} onChange={e=>confirmar(e.target.checked)}/>
          Já entreguei manualmente os itens de {offline.join(" e ")}. Eles ficarão registrados sem impressão.
        </label>}
        {!!grupos.length && <button type="button" className={botao+" w-full bg-emerald-700"}
          disabled={ocupado || (!!offline.length && !manual)} onClick={()=>consultar({p_confirmar:grupos})}>
          {offline.length===grupos.length ? "Registrar entrega manual" : "Confirmar envio"}
        </button>}
        <div className="flex justify-between">
          <button type="button" className={botao+" bg-slate-700"} disabled={ocupado} onClick={()=>consultar()}>Atualizar</button>
          <button type="button" className={botao} disabled={ocupado} onClick={()=>{abrir(false);definir(null)}}>Voltar</button>
        </div>
        {dados?.historico.map(t=><div key={t.id} className="border-t border-slate-700 pt-2">
          <strong>#{t.id} · {t.setor} · {t.hora}</strong>
          <p>{estados[t.estado]}</p>
          {dados.gerencia && !["manual","fila"].includes(t.estado) &&
            <button type="button" disabled={ocupado} className="min-h-11 text-orange-300" onClick={()=>{
              if (window.confirm("Confira a fila do Windows para evitar duplicidade. Reimprimir o pedido #"+t.id+"?")) consultar({p_reimprimir:t.id})
            }}>Reimprimir</button>}
        </div>)}
        <p className="text-xs text-slate-300">Em caso de redução ou cancelamento após o envio, avise o setor diretamente.</p>
      </section>
    </div>}
  </>
}
