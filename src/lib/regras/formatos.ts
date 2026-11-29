const fmtInteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const fmtMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtPercentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const fmtDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const fmtData = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' })

export const formatarNumero = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : fmtInteiro.format(n))
export const formatarKm = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : `${fmtInteiro.format(n)} km`)
export const formatarCentavos = (c: number | null | undefined): string => (c === null || c === undefined ? '—' : fmtMoeda.format(c / 100))
export const formatarPercentual = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : fmtPercentual.format(v)

export function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return '—'
  return fmtDataHora.format(new Date(iso)).replace(',', '')
}

/** Aceita "AAAA-MM-DD" (sem fuso) ou ISO completo. */
export function formatarData(valor: string | Date | null | undefined): string {
  if (!valor) return '—'
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [a, m, d] = valor.split('-')
    return `${d}/${m}/${a}`
  }
  return fmtData.format(typeof valor === 'string' ? new Date(valor) : valor)
}

export function formatarHoras(horas: number | null): string {
  if (horas === null) return '—'
  if (horas < 1) return `${Math.round(horas * 60)} min`
  if (horas < 48) return `${Math.floor(horas)}h${String(Math.round((horas % 1) * 60)).padStart(2, '0')}`
  const dias = Math.floor(horas / 24)
  return `${dias}d ${Math.floor(horas % 24)}h`
}

export function tempoRelativo(iso: string, agora: Date = new Date()): string {
  const seg = Math.round((agora.getTime() - new Date(iso).getTime()) / 1000)
  if (seg < 60) return 'agora'
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`
  if (seg < 86400 * 30) return `há ${Math.floor(seg / 86400)} d`
  return formatarData(iso)
}

/** Converte "2.774,04" / "2774.04" / 2774.04 em centavos. */
export function paraCentavos(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null
  if (typeof valor === 'number') return Number.isFinite(valor) && valor >= 0 ? Math.round(valor * 100) : null
  let t = String(valor).replace(/[R$\s]/g, '')
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}
