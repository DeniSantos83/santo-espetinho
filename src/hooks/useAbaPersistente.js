import { useState } from "react"

/**
 * Mantém a seção ativa ao trocar de aba ou atualizar a página.
 * A preferência é isolada por aba, perfil e usuário.
 */
export default function useAbaPersistente(perfil, usuarioId, valorInicial, opcoes) {
  const chave = `espetaria:aba:${perfil}:${usuarioId || "desconhecido"}`
  const [aba, setAba] = useState(() => {
    try {
      const salva = window.sessionStorage.getItem(chave)
      return opcoes.includes(salva) ? salva : valorInicial
    } catch {
      return valorInicial
    }
  })

  function mudarAba(novaAba) {
    if (!opcoes.includes(novaAba)) return
    setAba(novaAba)
    try {
      window.sessionStorage.setItem(chave, novaAba)
    } catch {
      // Sem armazenamento disponível, permanece navegável na sessão atual.
    }
  }

  return [aba, mudarAba]
}
