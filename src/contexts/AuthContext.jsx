import { createContext, useEffect, useRef, useState } from "react"
import { supabase } from "../lib/supabase"
import { chaveDeAtividade, monitorarInatividade } from "../lib/inatividadeSessao"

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
    let chaveAtividade
    let pararMonitoramento
    let sessaoExpirada = false

    function expirarSessao() {
      sessaoExpirada = true
      revisaoRef.current += 1
      usuarioComPerfilRef.current = null
      setUsuarioAuth(null)
      setPerfil(null)
      setErroPerfil("")
      setCarregando(false)

      supabase.auth.signOut({ scope: "local" }).then(({ error }) => {
        if (error) console.error("Erro ao encerrar sessão inativa:", error)
      }).catch(erro => console.error("Erro ao encerrar sessão inativa:", erro))
    }

    async function carregarSessao(session, revisao) {
      if (!ativo || revisao !== revisaoRef.current) return
      const user = session?.user ?? null
      const novaChave = user ? chaveDeAtividade(session) : undefined

      if (novaChave !== chaveAtividade) {
        pararMonitoramento?.()
        if (!novaChave) {
          try {
            window.localStorage.removeItem(chaveAtividade)
          } catch {
            // O armazenamento pode estar indisponível.
          }
        }
        chaveAtividade = novaChave
        sessaoExpirada = false
        pararMonitoramento = novaChave
          ? monitorarInatividade(novaChave, expirarSessao)
          : undefined
      }

      if (sessaoExpirada) return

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

      // A sessão de outro usuário ou a inicialização exigem nova consulta.
      revisaoRef.current += 1
      const revisao = revisaoRef.current
      Promise.resolve().then(() => carregarSessao(session, revisao))
    })

    return () => {
      ativo = false
      revisaoRef.current += 1
      subscription.unsubscribe()
      pararMonitoramento?.()
    }
  }, [])

  async function sair() {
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
    </AuthContext.Provider>
  )
}
