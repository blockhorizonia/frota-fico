import { describe, expect, it } from 'vitest'
import { MemoriaAdapter } from '../../src/lib/armazenamento/memoria-adapter'
import { BaseDados } from '../../src/lib/dados/base'
import { popularDemonstracao } from '../../src/lib/dados/demonstracao'
import { calcularPainel, criarContexto, derivarVeiculos, FILTROS_VAZIOS } from '../../src/lib/calculos'

describe('modo demonstração', () => {
  it('cria dados fictícios coerentes e válidos', async () => {
    const adapter = new MemoriaAdapter()
    const base = await BaseDados.criarNova(adapter, 'Demonstração')
    await popularDemonstracao(base)
    const outra = new BaseDados(adapter)
    await outra.carregar()
    expect(outra.problemas).toEqual([])
    expect(outra.veiculos.size).toBeGreaterThanOrEqual(20)
    expect(outra.ordens.size).toBe(46)
    const ctx = criarContexto(outra)
    const p = calcularPainel(ctx, derivarVeiculos(ctx), FILTROS_VAZIOS)
    expect(p.emManutencao).toBe(5)
    expect(p.slaVencido).toBe(2)
    expect(p.reservasAtivas).toBe(1)
    expect(outra.usuarios.some((u) => u.perfil === 'admin')).toBe(true)
    // nomes fictícios: todos marcados como exemplo/demonstração
    for (const u of outra.usuarios) expect(u.nome).toMatch(/exemplo|demonstra/i)
  })
})
