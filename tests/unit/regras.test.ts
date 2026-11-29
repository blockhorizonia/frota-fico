import { describe, expect, it } from 'vitest'
import { statusSla, horasEmAberto, prazoSla } from '../../src/lib/regras/sla'
import { avaliarPreventiva, previsaoPreventiva } from '../../src/lib/regras/preventiva'
import { diasEntre, statusTroca } from '../../src/lib/regras/troca'
import { normalizarPlaca, placaValida } from '../../src/lib/regras/placa'
import { interpretarPacotes } from '../../src/lib/regras/pacotes'
import { duracaoEmSegundos, formatarDuracao } from '../../src/lib/regras/duracao'
import { dataComHoraBrasilia, hojeBrasilia, inputLocalParaIso, interpretarData, isoParaInputLocal, serialExcelParaData } from '../../src/lib/regras/datas'
import { chaveTexto, levenshtein, slug, capitalizar } from '../../src/lib/regras/texto'
import { formatarCentavos, formatarData, formatarHoras, formatarKm, formatarPercentual, paraCentavos, tempoRelativo, formatarDataHora, formatarNumero } from '../../src/lib/regras/formatos'
import { CONFIGURACOES_PADRAO, RE_ID } from '../../src/lib/esquemas'

const cfg = CONFIGURACOES_PADRAO
const entrada = '2026-11-20T11:00:00.000Z' // 20/11 08:00 em Brasília
const os = (saida: string | null = null) => ({ status: 'em_andamento' as const, data_entrada: entrada, data_saida: saida })

describe('R1 — SLA (tabela 13.1 do prompt)', () => {
  it('71h59 → no prazo', () => expect(statusSla(os(), new Date('2026-11-23T10:59:00Z'), cfg)).toBe('no_prazo'))
  it('72h00 → atenção', () => expect(statusSla(os(), new Date('2026-11-23T11:00:00Z'), cfg)).toBe('atencao'))
  it('96h00 → atenção', () => expect(statusSla(os(), new Date('2026-11-24T11:00:00Z'), cfg)).toBe('atencao'))
  it('96h01 → vencido', () => expect(statusSla(os(), new Date('2026-11-24T11:01:00Z'), cfg)).toBe('vencido'))
  it('concluída em 48h fica no prazo para sempre', () => expect(statusSla(os('2026-11-22T11:00:00Z'), new Date('2027-05-01T00:00:00Z'), cfg)).toBe('no_prazo'))
  it('agendada e cancelada não têm SLA', () => {
    expect(statusSla({ status: 'agendada', data_entrada: null, data_saida: null }, new Date(), cfg)).toBe('sem_sla')
    expect(statusSla({ status: 'cancelada', data_entrada: entrada, data_saida: null }, new Date(), cfg)).toBe('sem_sla')
  })
  it('prazo = entrada + 96h', () => expect(prazoSla(entrada, 96)?.toISOString()).toBe('2026-11-24T11:00:00.000Z'))
  it('modo horas úteis ignora o fim de semana', () => {
    // sexta 21/11/2025 12:00 UTC até segunda 24/11/2025 12:00 UTC = 72h corridas, 24h úteis
    const o = { status: 'em_andamento' as const, data_entrada: '2025-11-21T12:00:00Z', data_saida: '2025-11-24T12:00:00Z' }
    expect(horasEmAberto(o, new Date(), 'corridas')).toBe(72)
    expect(horasEmAberto(o, new Date(), 'uteis')).toBe(24)
  })
  it('saída antes da entrada conta zero', () => expect(horasEmAberto({ status: 'concluida', data_entrada: entrada, data_saida: '2026-11-19T00:00:00Z' }, new Date())).toBe(0))
})

describe('R3 — preventiva', () => {
  it('Duster 9.000 km → atenção', () => expect(avaliarPreventiva(109_845, 100_845, 10_000, 1000).status).toBe('atencao'))
  it('10.000 km → vencida', () => expect(avaliarPreventiva(110_845, 100_845, 10_000, 1000).status).toBe('vencida'))
  it('Renegade 10.500 km → no prazo', () => expect(avaliarPreventiva(110_500, 100_000, 12_000, 1000).status).toBe('no_prazo'))
  it('sem referência', () => expect(avaliarPreventiva(100, null, 10_000, 1000).status).toBe('sem_referencia'))
  it('faltando', () => expect(avaliarPreventiva(105_000, 100_000, 10_000, 1000).kmFaltando).toBe(5000))
  it('previsão pela média diária', () => {
    expect(previsaoPreventiva(1000, 100, new Date('2026-11-01T12:00:00Z'))?.toISOString().slice(0, 10)).toBe('2026-11-11')
    expect(previsaoPreventiva(1000, null, new Date())).toBeNull()
    expect(previsaoPreventiva(null, 10, new Date())).toBeNull()
  })
})

describe('R4 — troca', () => {
  it('limites 599/600/729/730', () => expect([599, 600, 729, 730].map((d) => statusTroca(d, 600, 730))).toEqual(['dentro', 'proximo', 'proximo', 'necessaria']))
  it('sem data', () => expect(statusTroca(null, 600, 730)).toBe('sem_data'))
  it('dias entre', () => expect(diasEntre('2024-05-29', new Date(2026, 4, 29))).toBe(730))
})

describe('R8 — placa', () => {
  it('normaliza " abc-1d23 "', () => expect(normalizarPlaca(' abc-1d23 ')).toBe('ABC1D23'))
  it('aceita Mercosul e antiga', () => {
    expect(placaValida('ABC1D23')).toBe(true)
    expect(placaValida('ABC1234')).toBe(true)
  })
  it('rejeita inválidas', () => {
    expect(placaValida('AB1C234')).toBe(false)
    expect(placaValida('QEM1H4')).toBe(false)
    expect(placaValida('../x')).toBe(false)
  })
  it('remove espaço não separável', () => expect(normalizarPlaca('ABC 1D23')).toBe('ABC1D23'))
})

describe('pacotes', () => {
  it('"1, 2 3 e super"', () => expect(interpretarPacotes('1, 2 3 e super')).toEqual({ codigos: ['1', '2', '3', 'super'], todos: false }))
  it('"7 e 8" e número', () => {
    expect(interpretarPacotes('7 e 8').codigos).toEqual(['7', '8'])
    expect(interpretarPacotes(5).codigos).toEqual(['5'])
  })
  it('todos', () => expect(interpretarPacotes('Todos os pacotes').todos).toBe(true))
  it('vazio', () => expect(interpretarPacotes(null)).toEqual({ codigos: [], todos: false }))
})

describe('duração da telemetria', () => {
  it('fração de dia do Excel', () => {
    expect(duracaoEmSegundos(0.2342824074)).toBe(20242)
    expect(formatarDuracao(20242)).toBe('05:37:22')
  })
  it('hh:mm:ss, traço e número', () => {
    expect(duracaoEmSegundos('0:22:15')).toBe(1335)
    expect(duracaoEmSegundos('-')).toBeNull()
    expect(duracaoEmSegundos('3600')).toBe(3600)
    expect(duracaoEmSegundos(1)).toBe(86400)
    expect(duracaoEmSegundos(null)).toBeNull()
    expect(duracaoEmSegundos(-1)).toBeNull()
    expect(duracaoEmSegundos('abc')).toBeNull()
    expect(formatarDuracao(null)).toBe('—')
  })
})

describe('datas', () => {
  it('serial do Excel', () => expect(serialExcelParaData(45441)).toBe('2024-05-29'))
  it('formatos aceitos', () => {
    expect(interpretarData('29/05/2024')).toBe('2024-05-29')
    expect(interpretarData('2024-05-29')).toBe('2024-05-29')
    expect(interpretarData(45441)).toBe('2024-05-29')
    expect(interpretarData('31/02/2024')).toBeNull()
    expect(interpretarData('')).toBeNull()
    expect(interpretarData('1/2/24')).toBe('2024-02-01')
    expect(interpretarData(new Date('2024-05-29T00:00:00Z'))).toBe('2024-05-29')
    expect(interpretarData('45441')).toBe('2024-05-29')
    expect(interpretarData('xyz')).toBeNull()
  })
  it('hora de Brasília', () => {
    expect(dataComHoraBrasilia('2026-11-20', 8)).toBe('2026-11-20T11:00:00.000Z')
    expect(inputLocalParaIso('2026-11-20T08:00')).toBe('2026-11-20T11:00:00.000Z')
    expect(isoParaInputLocal('2026-11-20T11:00:00.000Z')).toBe('2026-11-20T08:00')
    expect(isoParaInputLocal(null)).toBe('')
    expect(inputLocalParaIso('lixo')).toBeNull()
    expect(hojeBrasilia(new Date('2026-11-30T02:00:00Z'))).toBe('2026-11-29')
  })
})

describe('texto e formatos', () => {
  it('chave, slug, levenshtein, capitalizar', () => {
    expect(chaveTexto('  Crixás ')).toBe('crixas')
    expect(slug('Oficina Sol Norte')).toBe('oficina-sol-norte')
    expect(RE_ID.test(slug('AB'))).toBe(true)
    expect(levenshtein('s-10', 's10')).toBe(1)
    expect(capitalizar('MEIRA MATOS')).toBe('Meira Matos')
  })
  it('formatos pt-BR', () => {
    expect(formatarKm(109845)).toBe('109.845 km')
    expect(formatarCentavos(277404)).toMatch(/R\$\s?2\.774,04/)
    expect(paraCentavos('2.774,04')).toBe(277404)
    expect(paraCentavos(2774.04)).toBe(277404)
    expect(paraCentavos('')).toBeNull()
    expect(paraCentavos('abc')).toBeNull()
    expect(formatarData('2026-11-29')).toBe('29/11/2026')
    expect(formatarDataHora('2026-11-20T11:00:00.000Z')).toBe('20/11/2026 08:00')
    expect(formatarHoras(0.5)).toBe('30 min')
    expect(formatarHoras(73.5)).toBe('3d 1h')
    expect(formatarHoras(5.5)).toBe('5h30')
    expect(formatarPercentual(0.25)).toMatch(/25\s?%/)
    expect(formatarNumero(null)).toBe('—')
    expect(tempoRelativo(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('há 5 min')
  })
})
