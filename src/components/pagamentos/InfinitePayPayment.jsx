import { useEffect, useState } from "react"
import { CheckCircle2, CreditCard, ExternalLink, RefreshCw } from "lucide-react"
import { supabase } from "../../lib/supabase"

export default function InfinitePayPayment({
  tipo, comandaId=null, itens=[], quantidadePessoas=1, onPaid=()=>{},
  mostrarTap=true, onPendingChange=()=>{},
}) {
  const [modalidade,setModalidade] = useState("checkout")
  const [metodo,setMetodo] = useState("credito")
  const [parcelas,setParcelas] = useState(1)
  const [tentativa,setTentativa] = useState(null)
  const [link,setLink] = useState("")
  const [tapLink,setTapLink] = useState("")
  const [status,setStatus] = useState("")
  const [erro,setErro] = useState("")
  const [carregando,setCarregando] = useState(false)

  useEffect(()=>{ onPendingChange(carregando || status==="pendente") },[carregando,status,onPendingChange])

  useEffect(() => {
    if (!tentativa || modalidade!=="checkout" || status==="pago" || status==="revisao") return
    let ativo=true
    async function verificar() {
      const { data,error }=await supabase.functions.invoke("infinitepay-integracao",{
        body:{acao:"situacao",tentativa_id:tentativa},
      })
      if (!ativo || error || !data) return
      setStatus(data.status)
      if (data.status==="pago") onPaid()
      if (data.status==="revisao")
        setErro("Pagamento recebido, mas a conta precisa de conciliação pela gerência: "+(data.erro_revisao||"verifique a transação."))
    }
    verificar()
    const interval=window.setInterval(verificar,5000)
    return ()=>{ativo=false;window.clearInterval(interval)}
  },[tentativa,modalidade,status,onPaid])

  async function iniciar() {
    if (carregando) return
    setCarregando(true);setErro("");setStatus("")
    try {
      const {data,error}=await supabase.functions.invoke("infinitepay-integracao",{
        body:{
          acao:"criar",tipo,meio:modalidade,
          comanda_id:tipo==="comanda"?comandaId:null,
          itens:tipo==="avulsa"?itens:[],
          quantidade_pessoas:quantidadePessoas,
          metodo,parcelas,
        }
      })
      if (error) {
        let mensagem=data?.erro || error.message
        try { const detalhe=await error.context?.json();mensagem=detalhe?.erro||mensagem } catch { /* sem corpo */ }
        throw new Error(mensagem)
      }
      if (data?.erro) throw new Error(data.erro)
      setTentativa(data.tentativa_id)
      if (modalidade==="checkout") {
        setLink(data.link_url)
        setTapLink("")
        setStatus("pendente")
      } else {
        setLink("")
        setTapLink(data.deeplink)
        setStatus("tap_iniciado")
      }
    } catch (e) {
      setErro(e.message||"Não foi possível iniciar a cobrança")
    } finally {setCarregando(false)}
  }

  return <section className="mt-4 space-y-3 rounded-xl border border-violet-500/30 bg-slate-900 p-4 text-white">
    <h3 className="flex items-center gap-2 font-bold"><CreditCard size={19} className="text-violet-300"/> InfinitePay</h3>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={()=>{setModalidade("checkout");setTentativa(null);setLink("");setTapLink("");setStatus("");setErro("")}}
        className={`min-h-11 rounded-lg border px-2 text-sm ${modalidade==="checkout"?"border-violet-400 bg-violet-700/50":"border-slate-700"}`}>Checkout Pix/cartão</button>
      <button type="button" disabled={!mostrarTap} onClick={()=>{setModalidade("tap");setTentativa(null);setLink("");setTapLink("");setStatus("");setErro("")}}
        className={`min-h-11 rounded-lg border px-2 text-sm disabled:opacity-50 ${modalidade==="tap"?"border-violet-400 bg-violet-700/50":"border-slate-700"}`}>InfiniteTap NFC</button>
    </div>
    {modalidade==="tap" && <>
      <p className="text-xs text-amber-200">InfiniteTap exige celular compatível com NFC e app instalado. O retorno ao PWA não comprova o pagamento: confira a aprovação no app antes de fechar a venda pelo método convencional.</p>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="Modalidade InfiniteTap" value={metodo} onChange={e=>setMetodo(e.target.value)}
          className="min-h-11 rounded-lg bg-slate-950 px-2">
          <option value="credito">Crédito</option><option value="debito">Débito</option>
        </select>
        <select aria-label="Parcelas" value={parcelas} onChange={e=>setParcelas(Number(e.target.value))}
          disabled={metodo==="debito"} className="min-h-11 rounded-lg bg-slate-950 px-2">
          {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}×</option>)}
        </select>
      </div>
    </>}
    <button type="button" onClick={iniciar} disabled={carregando || (modalidade==="checkout"&&status==="pendente")}
      className="min-h-11 w-full rounded-lg bg-violet-700 px-3 font-semibold disabled:opacity-50">
      {carregando?"Preparando...":modalidade==="checkout"?"Gerar checkout InfinitePay":"Preparar cobrança InfiniteTap"}
    </button>
    {link && <a href={link} target="_blank" rel="noopener noreferrer"
      className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-violet-400 px-3 font-semibold text-violet-200">
      <ExternalLink size={17}/> Abrir página de pagamento
    </a>}
    {tapLink && <a href={tapLink} className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-violet-400 px-3 font-semibold text-violet-200">
      <ExternalLink size={17}/> Abrir InfiniteTap no celular
    </a>}
    {status==="pendente" && <p role="status" className="flex items-center gap-2 text-xs text-amber-200"><RefreshCw size={14}/> Aguardando confirmação oficial do pagamento. Não feche esta conta manualmente enquanto a cobrança estiver pendente.</p>}
    {status==="pago" && <p role="status" className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 size={18}/> Pagamento confirmado e registrado.</p>}
    {erro && <p role="alert" className="text-sm text-red-300">{erro}</p>}
  </section>
}
