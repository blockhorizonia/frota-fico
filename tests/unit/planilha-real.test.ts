/**
 * Teste opcional com a planilha REAL (nunca versionada).
 * Rode localmente: PLANILHA_REAL=/caminho/Inventario_Rev_06.xlsm npx vitest run tests/unit/planilha-real.test.ts
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lerXlsx } from '../../src/lib/importacao/xlsx'
import { analisarPlanilha } from '../../src/lib/importacao/planilha-rev06'

const caminho = process.env.PLANILHA_REAL

describe.skipIf(!caminho)('planilha real (local)', () => {
  it('lê e analisa a Rev 06', () => {
    const abas = lerXlsx(new Uint8Array(readFileSync(caminho!)))
    const a = analisarPlanilha(abas)
    const resumo = {
      abas: abas.map((x) => x.nome),
      veiculos: a.veiculos.length,
      ordens: a.ordens.length,
      abertas: a.ordens.filter((o) => o.status === 'em_andamento').length,
      agendadas: a.ordens.filter((o) => o.status === 'agendada').length,
      reservas: a.ordens.filter((o) => o.reserva).length,
      telemetria: a.telemetria?.linhas.length,
      telemetriaErros: a.telemetria?.erros.length,
      fiscais: a.fiscais,
      descartadas: a.colunasDescartadas,
      problemasPorNivel: a.problemas.reduce<Record<string, number>>((m, p) => ((m[p.nivel] = (m[p.nivel] ?? 0) + 1), m), {}),
      fora: a.veiculosForaInventario.length, placaRuim: a.problemas.filter(p=>/fora do padrão/.test(p.motivo)).map(p=>`${p.aba}:${p.linha} ${p.valor}`), telAvisos: a.telemetria?.avisos.length, telErros: a.telemetria?.erros.slice(0,11), exemplosProblemas: a.problemas.filter(p=>p.aba!=='02_MANUTENÇÃO'||p.coluna!=='B').slice(20, 60).map((p) => `${p.nivel} ${p.aba}:${p.linha} ${p.coluna} [${p.valor}] ${p.motivo}`),
      oficinas: a.valores.oficinas?.length,
      exVeiculo: a.veiculos[0],
      exOS: a.ordens[0],
      exTel: a.telemetria?.linhas[5],
    }
    console.error(JSON.stringify(resumo, null, 1))
    expect(a.veiculos.length).toBeGreaterThan(90)
    // a coluna de senha é identificada e nunca entra nos veículos analisados
    expect(a.colunasDescartadas.join()).toMatch(/senha/i)
    expect(JSON.stringify(a.veiculos)).not.toMatch(/senha/i)
    expect(a.ordens.length + a.problemas.filter((p) => p.aba === '02_MANUTENÇÃO' && /fora do padrão/.test(p.motivo)).length).toBe(1038)
  })
})

import { MemoriaAdapter } from '../../src/lib/armazenamento/memoria-adapter'
import { BaseDados } from '../../src/lib/dados/base'
import { executarImportacao, montarPlano, sha256, sugerirMapas } from '../../src/lib/importacao/executar'
import { calcularPainel, criarContexto, derivarVeiculos, FILTROS_VAZIOS } from '../../src/lib/calculos'

describe.skipIf(!caminho)('importação completa da planilha real (local)', () => {
  it('importa, recarrega do disco e calcula o painel', async () => {
    const bytes = new Uint8Array(readFileSync(caminho!))
    const adapter = new MemoriaAdapter()
    const base = await BaseDados.criarNova(adapter, 'Teste', () => new Date('2026-11-29T20:00:00Z'))
    base.definirAutor({ id: 'u-teste', nome: 'Teste' })
    const analise = analisarPlanilha(lerXlsx(bytes))
    const mapas = sugerirMapas(base, analise)
    const plano = montarPlano(base, analise, mapas)
    const t0 = Date.now()
    const r = await executarImportacao(base, plano, analise, { nomeArquivo: 'rev06.xlsm', sha256: await sha256(bytes) })
    const ms = Date.now() - t0
    // recarrega de outra instância (como outro usuário)
    const outra = new BaseDados(adapter, () => new Date('2026-11-29T20:00:00Z'))
    await outra.carregar()
    const ctx = criarContexto(outra)
    const derivados = derivarVeiculos(ctx)
    const painel = calcularPainel(ctx, derivados, FILTROS_VAZIOS)
    const oficinas = mapas.oficinas.valores.map((v) => `${v.original} -> ${v.destino.tipo === 'novo' ? v.destino.nome : v.destino.tipo === 'existente' ? 'EXISTENTE ' + v.destino.id : 'ignorar'}${v.parecidos.length ? ' (parecidos: ' + v.parecidos.join('|') + ')' : ''}`)
    console.error(JSON.stringify({ ms, criados: r.criados, erros: r.erros.slice(0, 10), nErros: r.erros.length, problemasCarga: outra.problemas.slice(0, 5),
      painel: { ...painel, mensal: undefined, top10: painel.top10.slice(0, 3), oficinas: painel.oficinas.slice(0, 3) },
      cadastrosNovos: Object.fromEntries(Object.entries(plano.cadastrosNovos).map(([k, v]) => [k, v.length])),
      oficinasExemplo: oficinas.slice(0, 40), modelos: mapas.modelos.valores.map((v)=>`${v.original} -> ${JSON.stringify(v.destino)}`), combust: mapas.combustiveis.valores.map((v)=>`${v.original} -> ${JSON.stringify(v.destino)}`), bases: mapas.bases.valores.map((v)=>`${v.original} -> ${JSON.stringify(v.destino)}`),
      arquivos: adapter.todosOsCaminhos().length }, null, 1))
    expect(r.erros).toHaveLength(0)
    expect(outra.veiculos.size).toBe(analise.veiculos.length + analise.veiculosForaInventario.length)
    expect(outra.ordens.size).toBe(analise.ordens.length)
    expect(outra.problemas).toHaveLength(0)
    // nenhum valor da coluna de senha aparece em qualquer arquivo gravado
    const inv = lerXlsx(bytes, ['01_INVENTÁRIO'])[0]!
    const senhas = [...inv.linhas.entries()].filter(([n]) => n > 1).map(([, l]) => l.get('AF')).filter((v) => v !== undefined && String(v).length >= 3).map(String)
    console.error('valores de senha verificados:', senhas.length)
    for (const c of adapter.todosOsCaminhos()) {
      const txt = (await adapter.lerTexto(c)) ?? ''
      for (const senha of senhas) expect(txt.includes(senha) && !/^\d{3,}$/.test(senha) ? `${c} contém senha` : 'ok').toBe('ok')
    }
  }, 120_000)
})
