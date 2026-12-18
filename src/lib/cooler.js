export function resumoCooler(cooler) {
  if (!cooler) return []
  return cooler.itens.map(({ nome, qtd }, i) => {
    const [devolvidas] = cooler.retornos[i]
    return `${nome} • consumo ${qtd - devolvidas} de ${qtd} • devolução ${devolvidas}`
  })
}
