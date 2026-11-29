import { RE_NUMERO_OS, RE_NUMERO_RESERVA, RE_PLACA, type Entidade, type TipoCadastro } from '../esquemas'

/** Todos os caminhos da pasta de dados ficam aqui. Nenhum caminho é montado com texto livre. */

export const PASTA_SISTEMA = '_sistema'
export const ARQ_MANIFESTO = '_sistema/manifesto.json'
export const ARQ_CONFIG = '_sistema/configuracoes.json'
export const ARQ_USUARIOS = '_sistema/usuarios.json'
export const PASTA_LOCKS = '_sistema/locks'
export const PASTA_DIARIO = '_sistema/diario'
export const ARQ_ALIASES = 'cadastros/aliases.json'
export const PASTA_INDICES = 'indices'
export const ARQ_MARCA = 'indices/marca-d-agua.json'
export const ARQ_SEQUENCIAS = 'indices/sequencias.json'
export const PASTA_TELEMETRIA = 'telemetria'
export const PASTA_IMPORTACOES = 'importacoes'
export const PASTA_BACKUPS = 'backups'
export const PASTA_RELATORIOS = 'relatorios'

export const PASTAS_RAIZ = [
  '_sistema',
  '_sistema/locks',
  '_sistema/diario',
  'cadastros',
  'inventario',
  'manutencao',
  'reservas',
  'telemetria',
  'importacoes',
  'indices',
  'relatorios',
  'backups',
] as const

const VALIDADOR_ID: Record<Entidade, RegExp> = {
  inventario: RE_PLACA,
  manutencao: RE_NUMERO_OS,
  reservas: RE_NUMERO_RESERVA,
}

export function validarIdRegistro(entidade: Entidade, id: string): void {
  if (!VALIDADOR_ID[entidade].test(id)) throw new Error(`Identificador inválido para ${entidade}: "${id}"`)
}

export const pastaRegistro = (entidade: Entidade, id: string): string => {
  validarIdRegistro(entidade, id)
  return `${entidade}/${id}`
}
export const arqAtual = (entidade: Entidade, id: string): string => `${pastaRegistro(entidade, id)}/atual.json`
export const pastaHistorico = (entidade: Entidade, id: string): string => `${pastaRegistro(entidade, id)}/historico`
export const pastaAnexos = (id: string): string => `${pastaRegistro('manutencao', id)}/anexos`

/** "2026-11-29T20:08:15.123Z" → "2026-11-29T20-08-15-123Z" */
export const carimbo = (iso: string): string => iso.replace(/[:.]/g, '-')

export const nomeEvento = (iso: string, eventoId: string): string => `${carimbo(iso)}__${eventoId.slice(0, 8)}.json`
export const arqEvento = (entidade: Entidade, id: string, iso: string, eventoId: string): string =>
  `${pastaHistorico(entidade, id)}/${nomeEvento(iso, eventoId)}`

export const arqCadastro = (tipo: TipoCadastro): string => `cadastros/${tipo}.json`
export const pastaHistoricoCadastro = (tipo: string): string => `cadastros/historico/${tipo}`

export const diaDoIso = (iso: string): string => iso.slice(0, 10)
export const arqPonteiroDiario = (iso: string, eventoId: string): string =>
  `${PASTA_DIARIO}/${diaDoIso(iso)}/${carimbo(iso).slice(11)}__${eventoId.slice(0, 8)}.json`

export const arqIndice = (entidade: Entidade): string => `${PASTA_INDICES}/${entidade}.json`
export const arqTrava = (entidade: Entidade, id: string): string => {
  validarIdRegistro(entidade, id)
  return `${PASTA_LOCKS}/${entidade}__${id}.json`
}
export const arqTelemetria = (mes: string): string => {
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error(`Mês inválido: ${mes}`)
  return `${PASTA_TELEMETRIA}/${mes.slice(0, 4)}/${mes}.json`
}

/** Reconhece arquivos de conflito do OneDrive/SharePoint (ex.: "atual-NOTEBOOK-01.json", "atual (1).json"). */
export function pareceCopiaDeConflito(nome: string): boolean {
  if (nome === 'atual.json') return false
  if (/^atual.+\.json$/i.test(nome)) return true
  return /-(DESKTOP|NOTEBOOK|LAPTOP|PC)[-_A-Z0-9]*\.json$/i.test(nome) || /\(\d+\)\.json$/i.test(nome)
}
