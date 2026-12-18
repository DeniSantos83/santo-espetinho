export default function DevolucaoCooler({ cooler, bloqueado, aoAlterar }) {
  function alterar(indice, campo, valor) {
    const retornos = cooler.retornos.map(([devolvidas, aptas], i) => {
      if (i !== indice) return [devolvidas, aptas]
      return campo === 0 ? [valor, Math.min(valor, aptas)] : [devolvidas, valor]
    })
    aoAlterar({ ...cooler, retornos })
  }

  return (
    <fieldset disabled={bloqueado} className="mt-3 space-y-3 text-sm text-slate-200">
      <legend className="font-bold text-orange-300">Devoluções do cooler</legend>
      <p>Em “Revenda”, conte apenas as devolvidas fechadas e em condições de venda. As alterações são salvas automaticamente.</p>
      {cooler.itens.map(({ id, nome, qtd }, i) => (
        <div key={id}>
          <p>{nome} · consumo {qtd - cooler.retornos[i][0]} de {qtd}</p>
          <div className="flex flex-wrap gap-2">
            {["Devolvidas", "Revenda"].map((titulo, campo) => (
              <label key={titulo} className="flex-1">
                {titulo}
                <select aria-label={titulo + " — " + nome}
                  className="block min-h-11 w-full rounded-lg border border-slate-600 bg-slate-950 px-2"
                  value={cooler.retornos[i][campo]}
                  onChange={e => alterar(i, campo, Number(e.target.value))}>
                  {Array.from({ length: 1 + (campo ? cooler.retornos[i][0] : qtd) },
                    (_, n) => <option key={n}>{n}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  )
}
