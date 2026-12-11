const LIMITE_INATIVIDADE = 5 * 60 * 60 * 1000
const EVENTOS_ATIVIDADE = ["pointerdown", "keydown", "wheel"]

export function chaveDeAtividade(session) {
  const payload = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
  const { session_id } = JSON.parse(atob(payload))
  return `santo-espetinho:atividade:${session_id ?? session.user.id}`
}

export function monitorarInatividade(chave, aoExpirar) {
  let ultimaAtividade = lerAtividade() || Date.now()
  let timer

  function lerAtividade() {
    try {
      return Number(window.localStorage.getItem(chave)) || 0
    } catch {
      return 0
    }
  }

  function salvarAtividade() {
    try {
      window.localStorage.setItem(chave, String(ultimaAtividade))
    } catch {
      // Sem acesso ao armazenamento, a aba mantém o prazo em memória.
    }
  }

  function verificarPrazo(registrarAtividade = false) {
    window.clearTimeout(timer)
    ultimaAtividade = Math.max(ultimaAtividade, lerAtividade())
    const agora = Date.now()

    if (agora - ultimaAtividade >= LIMITE_INATIVIDADE) {
      parar()
      aoExpirar()
      return
    }

    if (registrarAtividade) {
      ultimaAtividade = agora
      salvarAtividade()
    }

    timer = window.setTimeout(verificarRetorno, LIMITE_INATIVIDADE - (agora - ultimaAtividade))
  }

  function registrar(evento) {
    if (evento.isTrusted) verificarPrazo(true)
  }

  function verificarRetorno() {
    verificarPrazo()
  }

  function sincronizar(evento) {
    if (evento.key === chave) verificarPrazo()
  }

  function parar() {
    window.clearTimeout(timer)
    for (const evento of EVENTOS_ATIVIDADE) window.removeEventListener(evento, registrar, true)
    window.removeEventListener("focus", verificarRetorno)
    window.removeEventListener("pageshow", verificarRetorno)
    window.removeEventListener("storage", sincronizar)
    document.removeEventListener("visibilitychange", verificarRetorno)
  }

  if (!lerAtividade()) salvarAtividade()
  for (const evento of EVENTOS_ATIVIDADE) {
    window.addEventListener(evento, registrar, { capture: true, passive: true })
  }
  window.addEventListener("focus", verificarRetorno)
  window.addEventListener("pageshow", verificarRetorno)
  window.addEventListener("storage", sincronizar)
  document.addEventListener("visibilitychange", verificarRetorno)
  verificarPrazo()

  return parar
}
