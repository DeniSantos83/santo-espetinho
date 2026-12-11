export const LIMITE_INATIVIDADE = 5 * 60 * 60 * 1000
export const AVISO_INATIVIDADE = 5 * 60 * 1000

export function estadoInatividade(ultima, agora) {
  const restante = LIMITE_INATIVIDADE - Math.max(0, agora - ultima)
  return {
    expirado: restante <= 0,
    aviso: restante > 0 && restante <= AVISO_INATIVIDADE ? Math.ceil(restante / 1000) : 0,
  }
}
