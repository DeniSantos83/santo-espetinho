import { createContext, useContext, useEffect, useMemo, useState } from "react"

const CHAVE = "nova-espetaria-tema"
const TemaContext = createContext(null)

function temaInicial() {
  try {
    return window.localStorage.getItem(CHAVE) === "claro" ? "claro" : "escuro"
  } catch {
    return "escuro"
  }
}

export function TemaProvider({ children }) {
  const [tema, setTema] = useState(temaInicial)

  useEffect(() => {
    document.documentElement.dataset.tema = tema
    document.documentElement.style.colorScheme = tema === "claro" ? "light" : "dark"
    try { window.localStorage.setItem(CHAVE, tema) } catch { /* armazenamento bloqueado */ }
  }, [tema])

  const valor = useMemo(() => ({
    tema,
    alternarTema: () => setTema(atual => atual === "claro" ? "escuro" : "claro"),
  }), [tema])

  return <TemaContext.Provider value={valor}>{children}</TemaContext.Provider>
}

export function useTema() {
  const contexto = useContext(TemaContext)
  if (!contexto) throw new Error("TemaProvider ausente")
  return contexto
}
