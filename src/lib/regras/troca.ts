export type StatusTroca = 'dentro' | 'proximo' | 'necessaria' | 'sem_data'

/** Dias corridos entre duas datas "AAAA-MM-DD" (ou Date), ignorando fuso. */
export function diasEntre(inicio: string, fim: Date): number {
  const [a, m, d] = inicio.split('-').map(Number)
  const inicioUtc = Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1)
  const fimUtc = Date.UTC(fim.getFullYear(), fim.getMonth(), fim.getDate())
  return Math.floor((fimUtc - inicioUtc) / 86_400_000)
}

/** Regra R4 (planilha: ≥ 730 dias substituição necessária; ≥ 600 próximo). */
export function statusTroca(dias: number | null, diasProximo: number, diasNecessaria: number): StatusTroca {
  if (dias === null) return 'sem_data'
  if (dias >= diasNecessaria) return 'necessaria'
  if (dias >= diasProximo) return 'proximo'
  return 'dentro'
}
