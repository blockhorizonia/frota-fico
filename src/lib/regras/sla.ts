import type { Configuracoes, OrdemServico } from '../esquemas'

export type StatusSla = 'no_prazo' | 'atencao' | 'vencido' | 'sem_sla'

const MS_HORA = 3_600_000

/** Horas úteis (seg–sex) entre duas datas — usado quando sla_modo = "uteis". */
function horasUteis(inicio: Date, fim: Date): number {
  let total = 0
  const cursor = new Date(inicio)
  while (cursor < fim) {
    const proxima = new Date(Math.min(cursor.getTime() + MS_HORA, fim.getTime()))
    const dia = cursor.getDay()
    if (dia !== 0 && dia !== 6) total += (proxima.getTime() - cursor.getTime()) / MS_HORA
    cursor.setTime(proxima.getTime())
  }
  return total
}

/** Horas que a OS está (ou ficou) na oficina. Null se não tem SLA. */
export function horasEmAberto(
  os: Pick<OrdemServico, 'status' | 'data_entrada' | 'data_saida'>,
  agora: Date,
  modo: Configuracoes['sla_modo'] = 'corridas',
): number | null {
  if (os.status === 'agendada' || os.status === 'cancelada' || !os.data_entrada) return null
  const inicio = new Date(os.data_entrada)
  const fim = os.data_saida ? new Date(os.data_saida) : agora
  if (fim <= inicio) return 0
  return modo === 'uteis' ? horasUteis(inicio, fim) : (fim.getTime() - inicio.getTime()) / MS_HORA
}

/**
 * Regra R1 (planilha: Prazo = entrada + 96h; ≥ 72h atenção; > 96h vencido).
 * horas > vencido → vencido · atenção ≤ horas ≤ vencido → atenção · abaixo → no prazo.
 */
export function statusSla(
  os: Pick<OrdemServico, 'status' | 'data_entrada' | 'data_saida'>,
  agora: Date,
  config: Pick<Configuracoes, 'sla_horas_atencao' | 'sla_horas_vencido' | 'sla_modo'>,
): StatusSla {
  const horas = horasEmAberto(os, agora, config.sla_modo)
  if (horas === null) return 'sem_sla'
  // arredonda para o minuto para não oscilar com milissegundos
  const minutos = Math.round(horas * 60)
  if (minutos > config.sla_horas_vencido * 60) return 'vencido'
  if (minutos >= config.sla_horas_atencao * 60) return 'atencao'
  return 'no_prazo'
}

export function prazoSla(dataEntrada: string | null, horasVencido: number): Date | null {
  if (!dataEntrada) return null
  return new Date(new Date(dataEntrada).getTime() + horasVencido * MS_HORA)
}
