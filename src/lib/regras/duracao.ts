/**
 * Converte durações da telemetria em segundos.
 * Aceita: "hh:mm:ss", fração de dia do Excel (0.2342824074), número de segundos (> 1),
 * "-" ou vazio (null).
 */
export function duracaoEmSegundos(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || valor < 0) return null
    return valor <= 1 ? Math.round(valor * 86_400) : Math.round(valor)
  }
  const texto = String(valor).trim()
  if (!texto || texto === '-') return null
  const hms = /^(\d{1,3}):(\d{2})(?::(\d{2}))?$/.exec(texto)
  if (hms) return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3] ?? 0)
  const numero = Number(texto.replace(',', '.'))
  if (Number.isFinite(numero)) return duracaoEmSegundos(numero)
  return null
}

export function formatarDuracao(segundos: number | null): string {
  if (segundos === null) return '—'
  const h = Math.floor(segundos / 3600)
  const m = Math.floor((segundos % 3600) / 60)
  const s = segundos % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
