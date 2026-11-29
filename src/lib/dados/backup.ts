import { unzipSync, zipSync, strFromU8 } from 'fflate'
import type { StorageAdapter } from '../armazenamento/adapter'
import { MemoriaAdapter } from '../armazenamento/memoria-adapter'
import { zManifesto } from '../esquemas'
import { hojeBrasilia } from '../regras/datas'
import { ARQ_MANIFESTO, PASTA_BACKUPS } from './caminhos'

const PASTAS_BACKUP = ['_sistema', 'cadastros', 'inventario', 'manutencao', 'reservas', 'telemetria', 'importacoes', 'indices']
const MANTER_BACKUPS = 30

/** Lista todos os arquivos de uma pasta, recursivamente. */
export async function listarRecursivo(
  adapter: StorageAdapter,
  pasta: string,
  ignorar: (caminho: string) => boolean = () => false,
): Promise<string[]> {
  const resultado: string[] = []
  const pilha = [pasta]
  while (pilha.length > 0) {
    const atual = pilha.pop()!
    for (const entrada of await adapter.listar(atual)) {
      if (!/^[A-Za-z0-9_.@-]+$/.test(entrada.nome)) continue
      const caminho = atual ? `${atual}/${entrada.nome}` : entrada.nome
      if (ignorar(caminho)) continue
      if (entrada.tipo === 'pasta') pilha.push(caminho)
      else resultado.push(caminho)
    }
  }
  return resultado.sort()
}

const ignorarNoBackup = (caminho: string): boolean =>
  /\/anexos(\/|$)/.test(caminho) || caminho.startsWith('_sistema/locks') || caminho.endsWith('.keep') || caminho.includes('.teste-gravacao')

/** Gera o ZIP de backup (sem anexos e sem a pasta de backups). */
export async function gerarBackupZip(adapter: StorageAdapter, progresso?: (feito: number, total: number) => void): Promise<Uint8Array> {
  const caminhos: string[] = []
  for (const pasta of PASTAS_BACKUP) caminhos.push(...(await listarRecursivo(adapter, pasta, ignorarNoBackup)))
  const arquivos: Record<string, Uint8Array> = {}
  let feito = 0
  for (const caminho of caminhos) {
    const bytes = await adapter.lerBytes(caminho)
    if (bytes) arquivos[caminho] = bytes
    feito += 1
    if (feito % 100 === 0) progresso?.(feito, caminhos.length)
  }
  if (!arquivos[ARQ_MANIFESTO]) throw new Error('Pasta sem manifesto: nada para copiar')
  return zipSync(arquivos, { level: 6 })
}

/** Backup automático: um por dia, mantendo os 30 mais recentes. Retorna o caminho criado ou null. */
export async function backupDiario(adapter: StorageAdapter, agora: Date = new Date()): Promise<string | null> {
  const caminho = `${PASTA_BACKUPS}/${hojeBrasilia(agora)}.zip`
  if (await adapter.existe(caminho)) return null
  const zip = await gerarBackupZip(adapter)
  await adapter.gravarBytes(caminho, zip)
  const existentes = (await adapter.listar(PASTA_BACKUPS)).filter((e) => e.tipo === 'arquivo' && /^\d{4}-\d{2}-\d{2}(_[\w-]+)?\.zip$/.test(e.nome))
  const ordenados = existentes.map((e) => e.nome).sort().reverse()
  for (const antigo of ordenados.slice(MANTER_BACKUPS)) await adapter.remover(`${PASTA_BACKUPS}/${antigo}`)
  return caminho
}

/** Backup com nome próprio (ex.: antes de importar ou restaurar). */
export async function backupNomeado(adapter: StorageAdapter, sufixo: string, agora: Date = new Date()): Promise<string> {
  const limpo = sufixo.replace(/[^A-Za-z0-9-]/g, '-').slice(0, 40)
  const caminho = `${PASTA_BACKUPS}/${hojeBrasilia(agora)}_${limpo}-${agora.getTime()}.zip`
  await adapter.gravarBytes(caminho, await gerarBackupZip(adapter))
  return caminho
}

export function lerZipBackup(bytes: Uint8Array): Record<string, Uint8Array> {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('O arquivo não é um ZIP')
  const arquivos = unzipSync(bytes)
  const manifesto = arquivos[ARQ_MANIFESTO]
  if (!manifesto) throw new Error('O ZIP não é um backup do sistema (manifesto ausente)')
  zManifesto.parse(JSON.parse(strFromU8(manifesto)))
  for (const caminho of Object.keys(arquivos)) {
    if (caminho.split('/').some((p) => p === '..' || !/^[A-Za-z0-9_.@-]+$/.test(p))) throw new Error(`Caminho inválido no backup: ${caminho}`)
  }
  return arquivos
}

/** Abre um backup só para consulta (em memória, somente leitura). */
export function adapterDeBackup(bytes: Uint8Array, nome: string): MemoriaAdapter {
  const adapter = new MemoriaAdapter(`Backup: ${nome}`, true)
  adapter.carregarArquivos(lerZipBackup(bytes))
  return adapter
}

/** Restaura: faz backup do estado atual e sobrescreve com os arquivos do ZIP. Apaga os índices para forçar reconstrução. */
export async function restaurarBackup(adapter: StorageAdapter, bytes: Uint8Array, agora: Date = new Date()): Promise<{ arquivos: number; backupAnterior: string }> {
  const arquivos = lerZipBackup(bytes)
  const backupAnterior = await backupNomeado(adapter, 'antes-de-restaurar', agora)
  let n = 0
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    if (caminho.startsWith('indices/')) continue
    await adapter.gravarBytes(caminho, conteudo)
    n += 1
  }
  await adapter.remover('indices')
  return { arquivos: n, backupAnterior }
}
