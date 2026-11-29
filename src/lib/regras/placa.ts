import { RE_PLACA } from '../esquemas'

/** Remove espaços (inclusive o não separável), hífen, ponto e barra, e põe em maiúsculas. */
export function normalizarPlaca(valor: string): string {
  return valor.toUpperCase().replace(/[\s\u00a0\-./]/g, '')
}

export function placaValida(valor: string): boolean {
  return RE_PLACA.test(normalizarPlaca(valor))
}
