import { Moon, Sun } from "lucide-react"
import { useTema } from "../../contexts/TemaContext"

export default function AlternarTema({ compacto = false }) {
  const { tema, alternarTema } = useTema()
  const claro = tema === "claro"
  return (
    <button
      type="button"
      onClick={alternarTema}
      aria-label={claro ? "Ativar modo escuro" : "Ativar modo claro"}
      title={claro ? "Ativar modo escuro" : "Ativar modo claro"}
      aria-pressed={claro}
      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm font-semibold text-slate-200 transition-colors hover:border-orange-500/50 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
    >
      {claro ? <Moon size={19} aria-hidden="true"/> : <Sun size={19} aria-hidden="true"/>}
      {!compacto && <span>{claro ? "Modo escuro" : "Modo claro"}</span>}
    </button>
  )
}
