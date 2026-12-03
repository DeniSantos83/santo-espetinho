import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.1"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const respond = (body: unknown, status=200) =>
  new Response(JSON.stringify(body), {status, headers:{...cors,"Content-Type":"application/json"}})

const apiUrl = "https://api.checkout.infinitepay.io"
const url = Deno.env.get("SUPABASE_URL") ?? ""
const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? ""
const role = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const handle = (Deno.env.get("INFINITEPAY_HANDLE") ?? "").replace(/^\\$/, "").trim()
const key = (Deno.env.get("INFINITEPAY_API_KEY") ?? "").trim()
const returnUrl = Deno.env.get("INFINITEPAY_RETURN_URL") ??
  "https://denisantos83.github.io/santo-espetinho/"
const admin = createClient(url,role,{auth:{persistSession:false,autoRefreshToken:false}})

async function confirmarNotificacao(payload: Record<string,unknown>) {
  const id = String(payload.order_nsu ?? "")
  const slug = String(payload.invoice_slug ?? payload.slug ?? "")
  const transaction = String(payload.transaction_nsu ?? "")
  if (!/^[0-9a-f-]{36}$/i.test(id) || !slug || !transaction) return {ok:false}
  const {data: tentativa,error:erroTentativa} = await admin.from("infinitepay_tentativas")
    .select("id,meio,valor_centavos,status").eq("id",id).maybeSingle()
  if (erroTentativa || !tentativa || tentativa.meio!=="checkout") return {ok:false}
  if (tentativa.status==="pago" || tentativa.status==="revisao") return {ok:true,status:tentativa.status}
  const resposta = await fetch(apiUrl+"/payment_check", {
    method:"POST", headers:{"Content-Type":"application/json", "X-Api-Key":key},
    body:JSON.stringify({handle,order_nsu:id,transaction_nsu:transaction,slug}),
  })
  if (!resposta.ok) return {ok:false}
  const verificado = await resposta.json()
  if (verificado.success !== true || verificado.paid !== true ||
      Number(verificado.amount) !== Number(tentativa.valor_centavos)) return {ok:false}
  const {data,error} = await admin.rpc("infinitepay_confirmar",{
    p_id:id,p_transacao_nsu:transaction,p_invoice_slug:slug,
    p_forma:String(verificado.capture_method||"pix"),
    p_valor_centavos:Number(verificado.amount),
  })
  if (error) throw error
  return {ok:true,status:data}
}

Deno.serve(async req => {
  if (req.method==="OPTIONS") return new Response(null,{headers:cors})
  if (req.method!=="POST") return respond({erro:"Método inválido"},405)
  if (!url || !anon || !role) return respond({erro:"Serviço indisponível"},503)
  let body:Record<string,unknown>
  try { body=await req.json() } catch {return respond({erro:"JSON inválido"},400)}

  // O webhook é público, mas nenhum evento fecha a conta sem payment_check.
  if (body.acao==="webhook" || (!body.acao && body.order_nsu && body.transaction_nsu)) {
    if (!handle || !key) return respond({erro:"Integração não configurada"},503)
    try {
      const res=await confirmarNotificacao(body)
      return respond(res,res.ok?200:400)
    } catch(e) {
      console.error("Erro de verificação InfinitePay",e)
      return respond({erro:"Falha temporária"},500)
    }
  }

  const authorization=req.headers.get("authorization")??""
  if (!authorization.startsWith("Bearer ")) return respond({erro:"Sessão necessária"},401)
  const token=authorization.slice(7)
  const userClient=createClient(url,anon,{
    global:{headers:{Authorization:"Bearer "+token}},
    auth:{persistSession:false,autoRefreshToken:false},
  })
  const {data:{user},error:userError}=await userClient.auth.getUser(token)
  if (userError || !user) return respond({erro:"Sessão inválida"},401)

  if (body.acao==="situacao") {
    const {data,error}=await userClient.rpc("infinitepay_situacao",{p_id:body.tentativa_id})
    return error ? respond({erro:error.message},403) : respond(data)
  }

  if (body.acao==="verificar") {
    if (!handle || !key) return respond({erro:"Integração não configurada"},503)
    const id=String(body.tentativa_id||"")
    const {error}=await userClient.rpc("infinitepay_situacao",{p_id:id})
    if (error) return respond({erro:"Sem permissão"},403)
    try {
      const resultado=await confirmarNotificacao({
        order_nsu:id,slug:body.slug,transaction_nsu:body.transaction_nsu,
      })
      return resultado.ok ? respond(resultado) : respond({erro:"Pagamento não confirmado"},409)
    } catch(e) {console.error("Verificação InfinitePay",e);return respond({erro:"Falha na verificação"},502)}
  }

  if (body.acao!=="criar") return respond({erro:"Ação inválida"},400)
  if (!handle) return respond({erro:"Informe INFINITEPAY_HANDLE nos segredos do Supabase"},503)
  const tipo=body.tipo==="avulsa"?"avulsa":"comanda"
  const meio=body.meio==="tap"?"tap":"checkout"
  if (meio==="checkout" && !key)
    return respond({erro:"Configure INFINITEPAY_API_KEY para checkout de pagamento único"},503)
  const {data:prepare,error:prepareError}=await userClient.rpc("infinitepay_preparar",{
    p_tipo:tipo,p_meio:meio,p_comanda_id:tipo==="comanda"?body.comanda_id:null,
    p_itens:tipo==="avulsa"?body.itens:[],p_quantidade_pessoas:body.quantidade_pessoas??1,
  })
  if (prepareError) return respond({erro:prepareError.message},400)
  const id=prepare.id
  if (meio==="tap") {
    const metodo=body.metodo==="debito"?"debit":"credit"
    const parcelas=Math.max(1,Math.min(12,Number(body.parcelas)||1))
    if (metodo==="credit" && Number(prepare.valor_centavos)/parcelas<100)
      return respond({erro:"Cada parcela deve ter ao menos R$ 1,00"},400)
    const query=new URLSearchParams({
      handle,amount:String(prepare.valor_centavos),payment_method:metodo,
      installments:String(metodo==="debit"?1:parcelas),order_id:id,
      // O retorno de um PWA não é uma confirmação confiável de cobrança.
      result_url:returnUrl,app_client_referrer:"NovaEspetariaBar",
    })
    return respond({tentativa_id:id,meio,deeplink:"infinitepaydash://infinitetap-app?"+query.toString()})
  }
  if (prepare.link_url) return respond({tentativa_id:id,meio,link_url:prepare.link_url})

  const options={
    single_payment:true,
    valid_until:new Date(Date.now()+20*60*1000).toISOString(),
  }
  const items=prepare.itens.map((i:{description:string,price:number,quantity:number})=>({
    description:i.description,price:i.price,quantity:i.quantity,
  }))
  const external=await fetch(apiUrl+"/links",{
    method:"POST",headers:{"Content-Type":"application/json","X-Api-Key":key},
    body:JSON.stringify({handle,items,order_nsu:id,redirect_url:returnUrl,
      webhook_url:url+"/functions/v1/infinitepay-integracao",options}),
  }).catch(()=>null)
  if (!external || !external.ok) {
    const detalhe=external?await external.text().catch(()=>""):"Falha de rede"
    console.error("InfinitePay /links",external?.status,detalhe.slice(0,400))
    return respond({erro:"Não foi possível gerar o link. Confira a configuração da InfinitePay."},502)
  }
  const linkData=await external.json()
  const link=String(linkData.url??linkData.link??linkData.checkout_url??"")
  if (!/^https:\/\//.test(link)) return respond({erro:"InfinitePay não devolveu um link válido"},502)
  const {error:salvarError}=await admin.rpc("infinitepay_salvar_link",{p_id:id,p_url:link})
  if (salvarError) return respond({erro:"Link gerado, mas não salvo. Não crie outra cobrança antes de conferir a conta InfinitePay."},502)
  return respond({tentativa_id:id,meio,link_url:link})
})
