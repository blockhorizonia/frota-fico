import type { Aba, ValorCelula } from './xlsx'
import type { LinhaTelemetria } from '../esquemas'
import { chaveTexto } from '../regras/texto'
import { normalizarPlaca, placaValida } from '../regras/placa'
import { interpretarData } from '../regras/datas'
import { duracaoEmSegundos } from '../regras/duracao'

export interface ErroTelemetria {
  linha: number
  valor: string
  motivo: string
}

export interface ResultadoTelemetria {
  linhas: LinhaTelemetria[]
  erros: ErroTelemetria[]
  /** linhas aceitas com correção (ex.: odômetro inicial descartado) */
  avisos: ErroTelemetria[]
  placasEncontradas: string[]
  lidas: number
}

const CABECALHOS: Record<keyof Omit<LinhaTelemetria, 'importacao_id'>, RegExp> = {
  placa: /^placa/,
  data: /^data/,
  km_percorridos: /kms?\.? percorridos/,
  odometro_inicial: /primer|primeiro|inicial/,
  odometro_final: /ultimo odometro|final/,
  segundos_conducao: /conduc/,
  segundos_parado: /^hrs?\.? parado$/,
  segundos_parado_motor_ligado: /motor ligado/,
}

const LETRAS_PADRAO: Record<keyof typeof CABECALHOS, string> = {
  placa: 'A',
  data: 'D',
  km_percorridos: 'E',
  odometro_inicial: 'F',
  odometro_final: 'G',
  segundos_conducao: 'H',
  segundos_parado: 'I',
  segundos_parado_motor_ligado: 'J',
}

function numero(v: ValorCelula | undefined): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v) : null
  const t = String(v).trim()
  if (!t || t === '-') return null
  const n = Number(t.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

/** Lê o export diário do rastreador (aba "KM Atual" da planilha ou arquivo XLSX/CSV). */
export function lerTelemetria(aba: Aba, importacaoId: string): ResultadoTelemetria {
  const numeros = [...aba.linhas.keys()].sort((a, b) => a - b)
  const linhaCab = numeros.find((n) => [...(aba.linhas.get(n)?.values() ?? [])].some((v) => /^placa$/i.test(String(v).trim()))) ?? 1
  const cab = aba.linhas.get(linhaCab) ?? new Map<string, ValorCelula>()
  const col = {} as Record<keyof typeof CABECALHOS, string>
  for (const campo of Object.keys(CABECALHOS) as (keyof typeof CABECALHOS)[]) {
    let achada = LETRAS_PADRAO[campo]
    for (const [letra, valor] of cab) {
      if (CABECALHOS[campo].test(chaveTexto(String(valor)))) {
        achada = letra
        break
      }
    }
    col[campo] = achada
  }

  const linhas = new Map<string, LinhaTelemetria>()
  const erros: ErroTelemetria[] = []
  const avisos: ErroTelemetria[] = []
  const placas = new Set<string>()
  let lidas = 0
  for (const n of numeros) {
    if (n <= linhaCab) continue
    const L = aba.linhas.get(n)!
    const placaBruta = L.get(col.placa)
    if (placaBruta === undefined || placaBruta === null || String(placaBruta).trim() === '') continue
    lidas += 1
    const placa = normalizarPlaca(String(placaBruta))
    if (!placaValida(placa)) {
      erros.push({ linha: n, valor: String(placaBruta), motivo: 'Placa inválida' })
      continue
    }
    const data = interpretarData(L.get(col.data))
    if (!data) {
      erros.push({ linha: n, valor: String(L.get(col.data) ?? ''), motivo: 'Data inválida' })
      continue
    }
    let inicial = numero(L.get(col.odometro_inicial))
    const final = numero(L.get(col.odometro_final))
    if (inicial !== null && final !== null && final < inicial) {
      // ruído do rastreador: mantém o último odômetro (é o que define o KM atual) e descarta o inicial
      avisos.push({ linha: n, valor: `${inicial} → ${final}`, motivo: 'Odômetro final menor que o inicial — odômetro inicial descartado' })
      inicial = null
    }
    const km = numero(L.get(col.km_percorridos)) ?? (inicial !== null && final !== null ? final - inicial : 0)
    placas.add(placa)
    linhas.set(`${placa}|${data}`, {
      placa,
      data,
      km_percorridos: km,
      odometro_inicial: inicial,
      odometro_final: final,
      segundos_conducao: duracaoEmSegundos(L.get(col.segundos_conducao)),
      segundos_parado: duracaoEmSegundos(L.get(col.segundos_parado)),
      segundos_parado_motor_ligado: duracaoEmSegundos(L.get(col.segundos_parado_motor_ligado)),
      importacao_id: importacaoId,
    })
  }
  return { linhas: [...linhas.values()], erros, avisos, placasEncontradas: [...placas].sort(), lidas }
}
