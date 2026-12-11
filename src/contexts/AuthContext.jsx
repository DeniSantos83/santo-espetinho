import { createContext, useEffect, useRef, useState } from "react"
import { supabase } from "../lib/supabase"

export const AuthContext = createContext({})

export function AuthProvider({ children }) {
  const [usuarioAuth, setUsuarioAuth] = useState(null)
  const [perfil, setPerfil] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erroPerfil, setErroPerfil] = useState("")
  const revisaoRef = useRef(0)
  const usuarioComPerfilRef = useRef(null)

  useEffect(() => {
    let ativo = true

    async function carregarSessao(session, revisao) {
      if (!ativo || revisao !== revisaoRef.current) return
      const user = session?.user ?? null

      setCarregando(true)
      setErroPerfil("")
      setUsuarioAuth(user)
      setPerfil(null)

      if (!user) {
        usuarioComPerfilRef.current = null
        setCarregando(false)
        return
      }

      try {
        const { data, error } = await supabase
          .from("usuarios")
          .select("*")
          .eq("auth_id", user.id)
          .maybeSingle()

        if (!ativo || revisao !== revisaoRef.current) return
        if (error) throw error

        if (!data?.ativo || !["admin", "gerente", "garcom", "producao"].includes(data.perfil)) {
          setErroPerfil("Seu usuário não possui um perfil ativo. Contate o administrador.")
        } else {
          setPerfil(data)
          usuarioComPerfilRef.current = user.id
        }
      } catch (erro) {
        if (!ativo || revisao !== revisaoRef.current) return
        console.error("Erro ao recuperar perfil:", erro)
        setErroPerfil("Não foi possível carregar seu perfil. Verifique a conexão e atualize a página.")
      } finally {
        if (ativo && revisao === revisaoRef.current) setCarregando(false)
      }
    }

    // Não executar uma consulta Supabase dentro do callback de AuthStateChange:
    // o cliente pode aguardar o callback antes de liberar operações de autenticação.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "INITIAL_SESSION" && event !== "SIGNED_IN" &&
          event !== "SIGNED_OUT" && event !== "USER_UPDATED") return

      // Supabase pode emitir SIGNED_IN ao voltar à aba do navegador.
      // Não desmontar as páginas se o usuário já possui perfil carregado.
      if (event === "SIGNED_IN" && session?.user?.id === usuarioComPerfilRef.current) return
      if (event === "SIGNED_IN" && session?.user?.id && !usuarioComPerfilRef.current) {
        try { localStorage.setItem("espetaria:atividade:" + session.user.id, String(Date.now())) } catch { /* sem armazenamento */ }
      }

      // A sessão de outro usuário ou a inicialização exigem nova consulta.
      revisaoRef.current += 1
      const revisao = revisaoRef.current
      Promise.resolve().then(() => carregarSessao(session, revisao))
    })

    return () => {
      ativo = false
      revisaoRef.current += 1
      subscription.unsubscribe()
    }
  }, [])

  const [aviso, setAviso] = useState(0)
  const continuarRef = useRef(null)

  useEffect(() => {
    if (!usuarioAuth?.id || !perfil || perfil.perfil === "producao") return
    const limite = 5 * 60 * 60 * 1000
    const chave = "espetaria:atividade:" + usuarioAuth.id
    let ultima = Date.now()
    let encerrando = false
    let ativo = true
    const ler = () => {
      try { return Number(localStorage.getItem(chave)) || 0 } catch { return 0 }
    }
    const salvar = () => {
      ultima = Date.now()
      try { localStorage.setItem(chave, String(ultima)) } catch { /* fallback em memória */ }
    }
    ultima = ler() || ultima
    if (!ler()) salvar()
    function verificar() {
      if (!ativo || encerrando) return
      ultima = Math.max(ultima, ler())
      const restante = limite - (Date.now() - ultima)
      if (restante <= 0) {
        encerrando = true
        setAviso(0)
        supabase.auth.signOut({ scope: "local" }).then(({ error }) => {
          if (!ativo) return
          if (error) { encerrando = false; setAviso(1); return }
          try { localStorage.removeItem(chave) } catch { /* sem armazenamento */ }
        }).catch(() => { if (ativo) { encerrando = false; setAviso(1) } })
      } else setAviso(restante <= 300000 ? Math.ceil(restante / 1000) : 0)
    }
    function atividade(evento) {
      if (evento && !evento.isTrusted) return
      verificar()
      if (encerrando || Date.now() - ultima >= limite) return
      salvar()
      setAviso(0)
    }
    continuarRef.current = atividade
    const eventos = ["pointerdown", "keydown", "touchstart", "wheel"]
    eventos.forEach(e => window.addEventListener(e, atividade, { passive: true }))
    window.addEventListener("storage", verificar)
    window.addEventListener("focus", verificar)
    document.addEventListener("visibilitychange", verificar)
    const timer = window.setInterval(verificar, 1000)
    verificar()
    return () => {
      ativo = false
      clearInterval(timer)
      eventos.forEach(e => window.removeEventListener(e, atividade))
      window.removeEventListener("storage", verificar)
      window.removeEventListener("focus", verificar)
      document.removeEventListener("visibilitychange", verificar)
      continuarRef.current = null
      setAviso(0)
    }
  }, [usuarioAuth?.id, perfil?.perfil])

  async function sair() {
    try { localStorage.removeItem('espetaria:atividade:' + usuarioAuth?.id) } catch { /* sem armazenamento */ }
    await supabase.auth.signOut()
    usuarioComPerfilRef.current = null
    setUsuarioAuth(null)
    setPerfil(null)
    setErroPerfil("")
  }

  return (
    <AuthContext.Provider value={{
      usuarioAuth,
      perfil,
      carregando,
      erroPerfil,
      sair,
    }}>
      {children}
      {aviso > 0 && <div role="status" style={{position:'fixed',bottom:16,right:16,zIndex:9999,background:'#181818',color:'#fff',padding:16,borderRadius:12,maxWidth:320}}><strong>Sessão prestes a expirar</strong><p>Por inatividade, sua sessão será encerrada em {Math.floor(aviso/60)}:{String(aviso%60).padStart(2,'0')}.</p><button type="button" onClick={() => continuarRef.current?.()}>Continuar conectado</button> <button type="button" onClick={sair}>Sair</button></div>}
    </AuthContext.Provider>
  )
}
