import { describe, expect, it } from 'vitest'
import { gerarPlanilhaFicticia, ESPERADO, SENHA_FICTICIA } from '../fixtures/gerar-planilha'
import { gerarXlsx, lerCsv, lerXlsx, colunaParaIndice, indiceParaColuna } from '../../src/lib/importacao/xlsx'
import { analisarPlanilha } from '../../src/lib/importacao/planilha-rev06'
import { executarImportacao, importacaoAnterior, montarPlano, sha256, sugerirMapas } from '../../src/lib/importacao/executar'
import { lerTelemetria } from '../../src/lib/importacao/telemetria'
import { sugerirNormalizacao, nomeCanonico } from '../../src/lib/importacao/normalizacao'
import { MemoriaAdapter } from '../../src/lib/armazenamento/memoria-adapter'
import { BaseDados } from '../../src/lib/dados/base'
import { calcularAlertas, calcularPainel, criarContexto, derivarVeiculos, FILTROS_VAZIOS, historicoTrimestral, kmMensal } from '../../src/lib/calculos'

const agora = () => new Date('2026-11-29T15:00:00Z')

describe('xlsx', () => {
  it('ida e volta com acentos, emoji, quebras de linha e números', () => {
    const bytes = gerarXlsx([{ nome: 'Aba Ç', cabecalho: ['Nome', 'Valor'], linhas: [['Crixás 🚗 <&>', 1.5], ['linha\nnova', null], [null, 42]] }], 'Título')
    const [aba] = lerXlsx(bytes)
    expect(aba!.nome).toBe('Aba Ç')
    expect(aba!.linhas.get(1)?.get('A')).toBe('Título')
    expect(aba!.linhas.get(3)?.get('A')).toBe('Nome')
    expect(aba!.linhas.get(4)?.get('A')).toBe('Crixás 🚗 <&>')
    expect(aba!.linhas.get(4)?.get('B')).toBe(1.5)
    expect(aba!.linhas.get(5)?.get('A')).toBe('linha\nnova')
    expect(aba!.linhas.get(6)?.get('B')).toBe(42)
  })
  it('colunas', () => {
    expect(colunaParaIndice('AF')).toBe(32)
    expect(indiceParaColuna(32)).toBe('AF')
  })
  it('rejeita arquivo que não é xlsx', () => {
    expect(() => lerXlsx(new Uint8Array([1, 2, 3, 4]))).toThrow(/não é um XLSX/)
  })
  it('CSV com ; e aspas', () => {
    const aba = lerCsv('PLACA;DATA;ULTIMO ODOMETRO\n"ABC1D23";29/11/2026;1000\nDEF4G56;30/11/2026;"2000"\n')
    expect(aba.linhas.get(2)?.get('A')).toBe('ABC1D23')
    expect(aba.linhas.get(3)?.get('C')).toBe(2000)
    const t = lerTelemetria(aba, 'x')
    expect(t.linhas).toHaveLength(2)
    expect(t.linhas[0]!.data).toBe('2026-11-29')
  })
})

describe('normalização', () => {
  it('agrupa variações e sugere existente', () => {
    const m = sugerirNormalizacao(
      'oficinas',
      [
        { original: 'Oficina Sol', quantidade: 10 },
        { original: 'oficina-sol', quantidade: 3 },
        { original: 'OFICINA SOL', quantidade: 1 },
        { original: 'Oficina Sol Norte', quantidade: 2 },
        { original: 'Mecanica Lua', quantidade: 4 },
        { original: 'Mecanica Luaa', quantidade: 1 },
      ],
      [{ id: 'ab-x', nome: 'AB', ativo: true }],
      [],
    )
    const destino = (o: string) => m.valores.find((v) => v.original === o)!.destino
    expect(destino('oficina-sol')).toEqual({ tipo: 'novo', nome: 'Oficina Sol' })
    expect(destino('OFICINA SOL')).toEqual({ tipo: 'novo', nome: 'Oficina Sol' })
    expect(destino('Oficina Sol Norte')).toEqual({ tipo: 'novo', nome: 'Oficina Sol Norte' })
    expect(m.valores.find((v) => v.original === 'Oficina Sol Norte')!.parecidos).toContain('Oficina Sol')
    expect(destino('Mecanica Luaa')).toEqual({ tipo: 'novo', nome: 'Mecanica Lua' })
    expect(nomeCanonico('Hibrid')).toBe('Híbrido')
    expect(nomeCanonico('MEIRA MATOS')).toBe('Meira Matos')
  })
})

describe('importação da planilha fictícia (mesma estrutura da Rev 06)', () => {
  it('analisa com as regras da planilha', () => {
    const a = analisarPlanilha(lerXlsx(gerarPlanilhaFicticia()))
    expect(a.veiculos).toHaveLength(ESPERADO.veiculosInventario)
    expect(a.veiculosForaInventario.map((v) => v.placa)).toEqual(['ZZZ9Z99'])
    expect(a.ordens).toHaveLength(ESPERADO.ordens)
    expect(a.ordens.filter((o) => o.status === 'em_andamento')).toHaveLength(ESPERADO.abertas)
    expect(a.ordens.filter((o) => o.status === 'agendada')).toHaveLength(ESPERADO.agendadas)
    expect(a.colunasDescartadas.join()).toMatch(/Senha/)
    expect(JSON.stringify(a)).not.toContain(SENHA_FICTICIA)
    const motivos = a.problemas.map((p) => p.motivo).join('\n')
    expect(motivos).toMatch(/Número na coluna Categoria/)
    expect(motivos).toMatch(/Saída antes da entrada/)
    expect(motivos).toMatch(/provável erro de digitação do ano/)
    expect(motivos).toMatch(/Status "Em Andamento" mas com data de saída/)
    expect(motivos).toMatch(/"Concluída" sem data de saída/)
    expect(motivos).toMatch(/Tipo vazio/)
    expect(motivos).toMatch(/fora do inventário/)
    const v1 = a.veiculos.find((v) => v.placa === 'AAA1A11')!
    expect(v1.pacotes).toEqual(['1', '2', '3', 'super'])
    expect(v1.valorCentavos).toBe(277404)
    expect(a.veiculos.find((v) => v.placa === 'AAA1A12')!.atendeTodasRegionais).toBe(true)
    expect(a.veiculos.find((v) => v.placa === 'AAA1A22')).toBeDefined()
    expect(a.telemetria!.linhas).toHaveLength(21)
    expect(a.telemetria!.avisos).toHaveLength(1)
  })

  it('grava tudo, cada item com histórico, e o painel bate com a conta manual', async () => {
    const bytes = gerarPlanilhaFicticia()
    const adapter = new MemoriaAdapter()
    const base = await BaseDados.criarNova(adapter, 'Teste', agora)
    base.definirAutor({ id: 'u-teste', nome: 'Teste' })
    const analise = analisarPlanilha(lerXlsx(bytes))
    const mapas = sugerirMapas(base, analise)
    const plano = montarPlano(base, analise, mapas)
    const hash = await sha256(bytes)
    const r = await executarImportacao(base, plano, analise, { nomeArquivo: 'ficticia.xlsm', sha256: hash })
    expect(r.erros).toEqual([])
    expect(r.criados.veiculos).toBe(ESPERADO.veiculosInventario + ESPERADO.veiculosForaInventario)
    expect(r.criados.ordens).toBe(ESPERADO.ordens)
    expect(r.criados.reservas).toBe(2)
    expect(await importacaoAnterior(base, hash)).not.toBeNull()

    // normalização: Crixás/Crixas viraram uma base só; FLEX/Flex → Flex; S-10/S10 → S10
    const bases = base.cadastros.bases.itens.map((i) => i.nome).sort()
    expect(bases).toEqual(['Alto Exemplo', 'Base Crixás', 'Base Norte', 'Nova Exemplo'])
    expect(base.cadastros.modelos.itens.filter((m) => /s.?10/i.test(m.nome))).toHaveLength(1)
    expect(base.cadastros.modelos.itens.find((m) => m.nome === 'Renegade')?.intervalo_preventiva_km).toBe(12000)
    expect(base.usuarios.map((u) => u.nome).sort()).toEqual(['Fiscal Exemplo Dois', 'Fiscal Exemplo Três', 'Fiscal Exemplo Um'])

    // cada item tem pasta com histórico; nenhuma senha em nenhum arquivo
    expect(await adapter.listar('inventario/AAA1A11/historico')).toHaveLength(1)
    expect(await adapter.listar('manutencao/MAN-000001/historico')).toHaveLength(1)
    for (const c of adapter.todosOsCaminhos()) expect((await adapter.lerTexto(c))?.includes(SENHA_FICTICIA) ?? false).toBe(false)

    // R2 na importação: veículo "Ativo" com OS aberta passa a Em manutenção
    expect(base.veiculos.get('AAA1A17')!.dados.status).toBe('em_manutencao')
    expect(base.veiculos.get('ZZZ9Z99')!.dados.status).toBe('desmobilizado')

    // reimportar o mesmo arquivo não duplica
    const r2 = await executarImportacao(base, montarPlano(base, analise, sugerirMapas(base, analise)), analise, { nomeArquivo: 'ficticia.xlsm', sha256: hash })
    expect(r2.criados.veiculos).toBe(0)
    expect(r2.criados.ordens).toBe(0)
    expect(base.ordens.size).toBe(ESPERADO.ordens)

    // outra instância (outro usuário) carrega igual
    const outra = new BaseDados(adapter, agora)
    await outra.carregar()
    expect(outra.problemas).toEqual([])
    const ctx = criarContexto(outra, agora())
    const derivados = derivarVeiculos(ctx)
    const p = calcularPainel(ctx, derivados, FILTROS_VAZIOS)
    // conta manual: 13 veículos − 2 desmobilizados (AAA1A14 + ZZZ9Z99) = 11
    expect(p.frotaTotal).toBe(11)
    expect(p.emManutencao).toBe(3)
    // AAA1A12 entrou 20/11 08:00 → 9 dias; AAA1A17 25/11 → 4 dias e 4h (> 96h); AAA1A21 27/11 → 55h
    expect(p.slaVencido).toBe(2)
    expect(p.reservasAtivas).toBe(2)
    expect(p.osSemReserva).toBe(1)
    expect(p.semCarro).toBe(1)
    expect(p.porFiscal.reduce((s, l) => s + l.frota, 0)).toBe(11)
    // KM atual vem da telemetria (maior odômetro final)
    const d11 = derivados.find((d) => d.registro.dados.placa === 'AAA1A11')!
    expect(d11.kmAtual).toBe(109_000 + [...Array(20)].reduce((s, _, i) => s + ((i + 1) % 6 === 0 ? 0 : 121 + i), 0))
    expect(d11.preventiva.status).toBe('vencida')
    expect(kmMensal(outra.telemetria).find((k) => k.placa === 'AAA1A11')?.km).toBe(d11.kmAtual! - 109_000)
    expect(historicoTrimestral(ctx, 2026, 'todos').find((l) => l.placa === 'AAA1A16')?.trimestres).toEqual([2, 0, 0, 0])
    const alertas = calcularAlertas(ctx, derivados, 0)
    expect(alertas[0]!.nivel).toBe('critico')
    expect(alertas.some((a) => a.id.startsWith('semres-'))).toBe(true)
    // filtro por período (R7): ano 2025 não tem OS aberta
    expect(calcularPainel(ctx, derivados, { ...FILTROS_VAZIOS, ano: 2025 }).emManutencao).toBe(0)
    expect(calcularPainel(ctx, derivados, { ...FILTROS_VAZIOS, ano: 2026, mes: 11 }).emManutencao).toBe(3)
  })
})
