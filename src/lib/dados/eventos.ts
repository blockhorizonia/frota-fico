import { APP_VERSAO, type Autor, type Evento } from '../esquemas'

export type Dados = Record<string, unknown>

function iguais(a: unknown, b: unknown): boolean {
  if (a === b) return true
  return JSON.stringify(a) === JSON.stringify(b)
}

/** Diferença rasa: só os campos que mudaram, com o valor de antes e o de depois. */
export function diferenca(antes: Dados, depois: Dados): { antes: Dados; depois: Dados } {
  const a: Dados = {}
  const d: Dados = {}
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)])
  for (const chave of chaves) {
    const va = antes[chave] ?? null
    const vd = depois[chave] ?? null
    if (!iguais(va, vd)) {
      a[chave] = va
      d[chave] = vd
    }
  }
  return { antes: a, depois: d }
}

export function criarEvento(params: {
  entidade: string
  registroId: string
  acao: string
  por: Autor
  em: string
  antes: Dados | null
  depois: Dados | null
  motivo?: string
  id?: string
}): Evento {
  return {
    id: params.id ?? crypto.randomUUID(),
    versao_schema: 1,
    entidade: params.entidade,
    registro_id: params.registroId,
    acao: params.acao,
    em: params.em,
    por: params.por,
    antes: params.antes,
    depois: params.depois,
    motivo: params.motivo ?? '',
    app_versao: APP_VERSAO,
  }
}

/** Ordem canônica dos eventos: data, depois id (desempate estável). */
export function ordenarEventos(eventos: Evento[]): Evento[] {
  return [...eventos].sort((x, y) => (x.em === y.em ? x.id.localeCompare(y.id) : x.em.localeCompare(y.em)))
}

/**
 * Soma os eventos e devolve o estado do item.
 * Evento sem "antes" (criação/importação) define o registro inteiro; os demais aplicam só o "depois".
 */
export function aplicarEventos(eventos: Evento[], ate?: string): { dados: Dados | null; versao: number; ultimo: Evento | null } {
  let dados: Dados | null = null
  let versao = 0
  let ultimo: Evento | null = null
  for (const evento of ordenarEventos(eventos)) {
    if (ate && evento.em > ate) break
    if (evento.antes === null && evento.depois) dados = { ...evento.depois }
    else if (evento.depois) dados = { ...(dados ?? {}), ...evento.depois }
    versao += 1
    ultimo = evento
  }
  return { dados, versao, ultimo }
}
