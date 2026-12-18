export function resumoCooler(cooler) {
  if (!cooler) return []
  return cooler.itens.map(({ nome, qtd }, i) => {
    const [devolvidas] = cooler.retornos[i]
    return `${nome} • consumo ${qtd - devolvidas} de ${qtd} • devolução ${devolvidas}`
  })
}

export function somenteCoolersDevolvidos(itens) {
  return itens.length > 0 && itens.every(item =>
    item.quantidade === 1 && item.subtotal != null && Number(item.subtotal) === 0 &&
    [6, 2, 2].every((qtd, i) => item.cooler?.retornos?.[i]?.[0] === qtd)
  )
}
