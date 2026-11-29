export type StatusPreventiva = 'no_prazo' | 'atencao' | 'vencida' | 'sem_referencia'

export interface ResultadoPreventiva {
  status: StatusPreventiva
  kmDesde: number | null
  kmFaltando: number | null
  intervalo: number
}

export const INTERVALO_PADRAO_KM = 10_000

/** Regra R3 (planilha: intervalo 10.000 km, Renegade 12.000; atenção 1.000 km antes). */
export function avaliarPreventiva(
  kmAtual: number | null,
  kmUltimaPreventiva: number | null,
  intervalo: number,
  margemAtencao: number,
): ResultadoPreventiva {
  if (kmUltimaPreventiva === null || kmAtual === null) {
    return { status: 'sem_referencia', kmDesde: null, kmFaltando: null, intervalo }
  }
  const kmDesde = Math.max(0, kmAtual - kmUltimaPreventiva)
  const kmFaltando = intervalo - kmDesde
  let status: StatusPreventiva = 'no_prazo'
  if (kmDesde >= intervalo) status = 'vencida'
  else if (kmDesde >= intervalo - margemAtencao) status = 'atencao'
  return { status, kmDesde, kmFaltando, intervalo }
}

/** Data prevista para a próxima preventiva com base na média diária. Null sem média. */
export function previsaoPreventiva(kmFaltando: number | null, mediaKmDia: number | null, hoje: Date): Date | null {
  if (kmFaltando === null || mediaKmDia === null || mediaKmDia <= 0) return null
  const dias = Math.max(0, Math.ceil(kmFaltando / mediaKmDia))
  const data = new Date(hoje)
  data.setDate(data.getDate() + dias)
  return data
}
