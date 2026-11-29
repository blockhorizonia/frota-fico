/** Utilitários de data no fuso de Brasília. */
export const FUSO = 'America/Sao_Paulo'

/** Converte número serial do Excel (dias desde 1899-12-30) em "AAAA-MM-DD". */
export function serialExcelParaData(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2_958_465) return null
  const ms = Math.round((serial - 25569) * 86_400_000)
  const d = new Date(ms)
  return d.toISOString().slice(0, 10)
}

/** Aceita serial do Excel, "dd/mm/aaaa", "aaaa-mm-dd" ou Date. Retorna "AAAA-MM-DD" ou null. */
export function interpretarData(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') return null
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10)
  if (typeof valor === 'number') return serialExcelParaData(valor)
  const texto = String(valor).trim()
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(texto)
  if (br) {
    const ano = br[3]!.length === 2 ? 2000 + Number(br[3]) : Number(br[3])
    return validarData(ano, Number(br[2]), Number(br[1]))
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto)
  if (iso) return validarData(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  const numero = Number(texto)
  if (Number.isFinite(numero)) return serialExcelParaData(numero)
  return null
}

function validarData(ano: number, mes: number, dia: number): string | null {
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  return d.toISOString().slice(0, 10)
}

/** Data "AAAA-MM-DD" + hora local de Brasília (UTC-3, sem horário de verão desde 2019) → ISO UTC. */
export function dataComHoraBrasilia(data: string, hora: number, minuto = 0): string {
  const [a, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1, hora + 3, minuto)).toISOString()
}

/** Valor de <input type="datetime-local"> (hora de Brasília) → ISO UTC. */
export function inputLocalParaIso(valor: string): string | null {
  const r = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(valor)
  if (!r) return null
  return new Date(Date.UTC(Number(r[1]), Number(r[2]) - 1, Number(r[3]), Number(r[4]) + 3, Number(r[5]))).toISOString()
}

/** ISO UTC → valor para <input type="datetime-local"> em hora de Brasília. */
export function isoParaInputLocal(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() - 3 * 3_600_000)
  return d.toISOString().slice(0, 16)
}

/** Data de hoje em Brasília como "AAAA-MM-DD". */
export function hojeBrasilia(agora: Date = new Date()): string {
  return new Date(agora.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)
}

/** "AAAA-MM-DD" → Date à meia-noite de Brasília. */
export function dataParaDate(data: string): Date {
  return new Date(dataComHoraBrasilia(data, 0))
}
