import { describe, expect, it, beforeEach } from 'vitest'
import { MemoriaAdapter } from '../../src/lib/armazenamento/memoria-adapter'
import { partesDoCaminho } from '../../src/lib/armazenamento/adapter'
import { BaseDados, ErroConflito, ErroValidacao } from '../../src/lib/dados/base'
import { aplicarEventos, criarEvento, diferenca } from '../../src/lib/dados/eventos'
import { pareceCopiaDeConflito, arqEvento } from '../../src/lib/dados/caminhos'
import { backupDiario, gerarBackupZip, adapterDeBackup, restaurarBackup, listarRecursivo } from '../../src/lib/dados/backup'
import { abrirOS, aplicarMudancaStatusOS, criarReserva, criarVeiculo, devolverReserva, veiculoVazio, desmobilizarVeiculo, reativarVeiculo, adicionarAnexo, removerAnexo, comentarOS, entregarReserva, cancelarReserva, atualizarVeiculo, atualizarOS, lerAnexo, detectarTipoArquivo } from '../../src/lib/servicos/operacoes'
import { mesclarCadastro, salvarItemCadastro, usosDoCadastro } from '../../src/lib/servicos/cadastros'
import type { Veiculo } from '../../src/lib/esquemas'

let relogio = new Date('2026-11-29T15:00:00Z')
const agora = () => relogio
const autor = { id: 'u-teste', nome: 'Pessoa Teste' }

async function novaBase(): Promise<{ base: BaseDados; adapter: MemoriaAdapter }> {
  const adapter = new MemoriaAdapter()
  const base = await BaseDados.criarNova(adapter, 'Teste', agora)
  base.definirAutor(autor)
  return { base, adapter }
}
const veiculo = (placa: string, extra: Partial<Veiculo> = {}): Veiculo => ({ ...veiculoVazio(placa), fiscal_usuario_id: null, ...extra })

beforeEach(() => {
  relogio = new Date('2026-11-29T15:00:00Z')
})

describe('eventos', () => {
  it('diferença rasa', () => {
    expect(diferenca({ a: 1, b: 2, c: [1] }, { a: 1, b: 3, c: [1] })).toEqual({ antes: { b: 2 }, depois: { b: 3 } })
  })
  it('3 eventos em ordem → versão 3', () => {
    const e1 = criarEvento({ entidade: 'x', registroId: 'r', acao: 'criado', por: autor, em: '2026-11-01T00:00:00Z', antes: null, depois: { a: 1, b: 1 } })
    const e2 = criarEvento({ entidade: 'x', registroId: 'r', acao: 'alterado', por: autor, em: '2026-11-05T00:00:00Z', antes: { a: 1 }, depois: { a: 2 } })
    const e3 = criarEvento({ entidade: 'x', registroId: 'r', acao: 'alterado', por: autor, em: '2026-11-10T00:00:00Z', antes: { b: 1 }, depois: { b: 9 } })
    const r = aplicarEventos([e3, e1, e2])
    expect(r.dados).toEqual({ a: 2, b: 9 })
    expect(r.versao).toBe(3)
    expect(aplicarEventos([e1, e2, e3], '2026-11-06T00:00:00Z').dados).toEqual({ a: 2, b: 1 })
  })
})

describe('caminhos seguros', () => {
  it('rejeita ".." e caracteres estranhos', () => {
    expect(() => partesDoCaminho('inventario/../x')).toThrow()
    expect(() => partesDoCaminho('a b/c')).toThrow()
    expect(() => arqEvento('inventario', '../x', '2026-01-01T00:00:00Z', 'abc')).toThrow()
  })
  it('detecta cópias de conflito do OneDrive', () => {
    expect(pareceCopiaDeConflito('atual-NOTEBOOK-01.json')).toBe(true)
    expect(pareceCopiaDeConflito('atual (1).json')).toBe(true)
    expect(pareceCopiaDeConflito('atual.json')).toBe(false)
  })
})

describe('base: histórico por item', () => {
  it('cria a estrutura da pasta', async () => {
    const { adapter } = await novaBase()
    const caminhos = adapter.todosOsCaminhos()
    expect(caminhos).toContain('_sistema/manifesto.json')
    expect(caminhos).toContain('cadastros/pacotes.json')
    expect(caminhos.some((c) => c.startsWith('backups/'))).toBe(true)
  })

  it('cada alteração gera um arquivo de evento + ponteiro no diário + atual.json', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    relogio = new Date('2026-11-29T16:00:00Z')
    const r = base.veiculos.get('ABC1D23')!
    await atualizarVeiculo(base, { ...r.dados, observacoes: 'nova obs' }, r.meta.ultimo_evento_id, 'teste')
    const historico = await adapter.listar('inventario/ABC1D23/historico')
    expect(historico).toHaveLength(2)
    expect(historico[0]!.nome).toMatch(/^2026-11-29T15-00-00-000Z__[0-9a-f]{8}\.json$/)
    expect(await adapter.listar('_sistema/diario/2026-11-29')).toHaveLength(2 + 0)
    const atual = JSON.parse((await adapter.lerTexto('inventario/ABC1D23/atual.json'))!)
    expect(atual.versao).toBe(2)
    expect(atual.dados.observacoes).toBe('nova obs')
    const eventos = await base.lerHistorico('inventario', 'ABC1D23')
    expect(eventos[0]!.antes).toEqual({ observacoes: '' })
    expect(eventos[0]!.depois).toEqual({ observacoes: 'nova obs' })
    expect(eventos[0]!.por).toEqual(autor)
  })

  it('conflito: atual.json mudou entre abrir e salvar → nada é gravado', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    const carregado = base.veiculos.get('ABC1D23')!
    // outro usuário (outra instância) altera
    const outra = new BaseDados(adapter, agora)
    await outra.carregar()
    outra.definirAutor({ id: 'u-outro', nome: 'Outra Pessoa' })
    const r2 = outra.veiculos.get('ABC1D23')!
    await atualizarVeiculo(outra, { ...r2.dados, observacoes: 'do outro' }, r2.meta.ultimo_evento_id)
    const antes = (await adapter.listar('inventario/ABC1D23/historico')).length
    await expect(atualizarVeiculo(base, { ...carregado.dados, observacoes: 'meu' }, carregado.meta.ultimo_evento_id)).rejects.toBeInstanceOf(ErroConflito)
    expect((await adapter.listar('inventario/ABC1D23/historico')).length).toBe(antes)
    // forçar (manter a minha) grava e registra
    await atualizarVeiculo(base, { ...carregado.dados, observacoes: 'meu' }, '', 'Resolução de conflito', true)
    expect(base.veiculos.get('ABC1D23')!.dados.observacoes).toBe('meu')
  })

  it('outro usuário vê alterações pelo diário', async () => {
    const { base, adapter } = await novaBase()
    const outra = new BaseDados(adapter, agora)
    await outra.carregar()
    await criarVeiculo(base, veiculo('ABC1D23'))
    expect(outra.veiculos.has('ABC1D23')).toBe(false)
    expect(await outra.verificarNovidades()).toBe(1)
    expect(outra.veiculos.has('ABC1D23')).toBe(true)
    expect(await outra.verificarNovidades()).toBe(0)
  })

  it('validação: placa inválida e duplicada', async () => {
    const { base } = await novaBase()
    await expect(criarVeiculo(base, veiculo('XX'))).rejects.toBeInstanceOf(ErroValidacao)
    await criarVeiculo(base, veiculo('ABC1D23'))
    await expect(criarVeiculo(base, veiculo('ABC1D23'))).rejects.toThrow(/já está cadastrada/)
  })

  it('evento inválido no disco não quebra; aparece em integridade', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    await adapter.gravarTexto('inventario/ABC1D23/historico/2026-11-30T00-00-00-000Z__deadbeef.json', '{quebrado')
    const eventos = await base.lerHistorico('inventario', 'ABC1D23')
    expect(eventos).toHaveLength(1)
    expect(base.problemas.some((p) => p.tipo === 'arquivo_invalido')).toBe(true)
  })

  it('apagar índices e reconstruir devolve o mesmo estado; atual.json apagado é recriado', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23', { observacoes: 'x' }))
    await criarVeiculo(base, veiculo('DEF4G56'))
    await adapter.remover('indices')
    await adapter.remover('inventario/DEF4G56/atual.json')
    const outra = new BaseDados(adapter, agora)
    await outra.carregar()
    expect(outra.veiculos.get('ABC1D23')!.dados.observacoes).toBe('x')
    expect(outra.veiculos.has('DEF4G56')).toBe(true)
    expect(await adapter.existe('inventario/DEF4G56/atual.json')).toBe(true)
    const r = await outra.reconstruirTudo()
    expect(r.itens).toBe(2)
    expect(r.divergencias).toHaveLength(0)
  })

  it('estado em uma data', async () => {
    const { base } = await novaBase()
    relogio = new Date('2026-11-01T12:00:00Z')
    await criarVeiculo(base, veiculo('ABC1D23', { observacoes: 'v1' }))
    relogio = new Date('2026-11-05T12:00:00Z')
    let r = base.veiculos.get('ABC1D23')!
    await atualizarVeiculo(base, { ...r.dados, observacoes: 'v2' }, r.meta.ultimo_evento_id)
    relogio = new Date('2026-11-10T12:00:00Z')
    r = base.veiculos.get('ABC1D23')!
    await atualizarVeiculo(base, { ...r.dados, observacoes: 'v3' }, r.meta.ultimo_evento_id)
    expect((await base.estadoEmData('inventario', 'ABC1D23', '2026-11-06T23:59:59Z'))?.observacoes).toBe('v2')
    expect(await base.estadoEmData('inventario', 'ABC1D23', '2026-10-01T00:00:00Z')).toBeNull()
  })

  it('travas de edição', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    const outra = new BaseDados(adapter, agora)
    await outra.carregar()
    outra.definirAutor({ id: 'u-outro', nome: 'Outra' })
    await outra.adquirirTrava('inventario', 'ABC1D23')
    expect((await base.verTrava('inventario', 'ABC1D23'))?.por.nome).toBe('Outra')
    relogio = new Date(relogio.getTime() + 16 * 60_000)
    expect(await base.verTrava('inventario', 'ABC1D23')).toBeNull()
    await base.verificarIntegridadeRapida()
    expect(base.problemas.some((p) => p.tipo === 'trava_vencida')).toBe(true)
    expect(await base.removerTravasVencidas()).toBe(1)
  })

  it('modo somente leitura não grava', async () => {
    const { adapter } = await novaBase()
    const leitura = new MemoriaAdapter('ro', true)
    leitura.carregarArquivos(Object.fromEntries(await Promise.all(adapter.todosOsCaminhos().map(async (c) => [c, (await adapter.lerBytes(c))!] as const))))
    const base = new BaseDados(leitura, agora)
    await base.carregar()
    expect(base.somenteLeitura).toBe(true)
    await expect(criarVeiculo(base, veiculo('ABC1D23'))).rejects.toThrow(/somente leitura/)
  })

  it('numeração de OS não repete', async () => {
    const { base } = await novaBase()
    expect(await base.proximoNumero('MAN')).toBe('MAN-000001')
    expect(await base.proximoNumero('MAN')).toBe('MAN-000002')
    expect(await base.proximoNumero('RES')).toBe('RES-000001')
  })
})

describe('R2 — OS e veículo sincronizados', () => {
  it('abrir OS põe o veículo em manutenção; concluir preventiva volta e registra KM', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23', { km_ultima_preventiva: 90_000 }))
    const numero = await abrirOS(base, { veiculo_placa: 'ABC1D23', tipo: 'preventiva', descricao: 'Revisão 100 mil', oficina_id: null, pacote_id: null, status: 'em_andamento', data_agendada: null, data_entrada: '2026-11-29T11:00:00Z', km_entrada: 100_100, responsavel_acao: 'locadora', observacoes: '' })
    expect(base.veiculos.get('ABC1D23')!.dados.status).toBe('em_manutencao')
    expect(base.ordens.get(numero)!.dados.status_veiculo_anterior).toBe('ativo')
    relogio = new Date('2026-11-30T20:00:00Z')
    await aplicarMudancaStatusOS(base, numero, 'concluida', { data_saida: '2026-11-30T19:00:00Z', km_entrada: 100_100 }, 'Pronto', base.ordens.get(numero)!.meta.ultimo_evento_id)
    const v = base.veiculos.get('ABC1D23')!.dados
    expect(v.status).toBe('ativo')
    expect(v.km_ultima_preventiva).toBe(100_100)
    expect(v.data_ultima_preventiva).toBe('2026-11-30')
    // 1 evento novo no histórico da OS para cada mudança, e no do veículo
    expect((await adapter.listar(`manutencao/${numero}/historico`)).length).toBe(2)
    expect((await adapter.listar('inventario/ABC1D23/historico')).length).toBe(3)
    await expect(aplicarMudancaStatusOS(base, numero, 'em_andamento', {}, '', base.ordens.get(numero)!.meta.ultimo_evento_id)).rejects.toThrow(/encerrada/)
  })

  it('com duas OS abertas o veículo só volta quando a última fecha; agendada não mexe no veículo', async () => {
    const { base } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    const nova = { veiculo_placa: 'ABC1D23', tipo: 'corretiva' as const, descricao: 'Problema A', oficina_id: null, pacote_id: null, status: 'em_andamento' as const, data_agendada: null, data_entrada: '2026-11-29T11:00:00Z', km_entrada: null, responsavel_acao: null, observacoes: '' }
    const a = await abrirOS(base, nova)
    const b = await abrirOS(base, { ...nova, descricao: 'Problema B' })
    await aplicarMudancaStatusOS(base, a, 'concluida', { data_saida: '2026-11-29T14:00:00Z' }, '', base.ordens.get(a)!.meta.ultimo_evento_id)
    expect(base.veiculos.get('ABC1D23')!.dados.status).toBe('em_manutencao')
    await aplicarMudancaStatusOS(base, b, 'cancelada', {}, 'engano', base.ordens.get(b)!.meta.ultimo_evento_id)
    expect(base.veiculos.get('ABC1D23')!.dados.status).toBe('ativo')
    const ag = await abrirOS(base, { ...nova, status: 'agendada', data_entrada: null, data_agendada: '2026-12-02T11:00:00Z' })
    expect(base.veiculos.get('ABC1D23')!.dados.status).toBe('ativo')
    await aplicarMudancaStatusOS(base, ag, 'em_andamento', { data_entrada: '2026-12-02T11:00:00Z' }, '', base.ordens.get(ag)!.meta.ultimo_evento_id)
    expect(base.veiculos.get('ABC1D23')!.dados.status).toBe('em_manutencao')
    await expect(aplicarMudancaStatusOS(base, ag, 'concluida', {}, '', base.ordens.get(ag)!.meta.ultimo_evento_id)).rejects.toThrow(/saída/)
  })

  it('reservas: um veículo não pode estar em duas reservas ativas', async () => {
    const { base } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    await criarVeiculo(base, veiculo('DEF4G56'))
    await criarVeiculo(base, veiculo('GHI7J89', { status: 'reserva' }))
    const nova = { tipo: 'corretiva' as const, descricao: 'Problema A', oficina_id: null, pacote_id: null, status: 'em_andamento' as const, data_agendada: null, data_entrada: '2026-11-29T11:00:00Z', km_entrada: null, responsavel_acao: null, observacoes: '' }
    const a = await abrirOS(base, { ...nova, veiculo_placa: 'ABC1D23' })
    const b = await abrirOS(base, { ...nova, veiculo_placa: 'DEF4G56' })
    const r = await criarReserva(base, { os_numero: a, veiculo_reserva_placa: 'GHI7J89', placa_externa: null, modelo: '', status: 'ativa', data_entrega: '2026-11-29T12:00:00Z' })
    await expect(criarReserva(base, { os_numero: b, veiculo_reserva_placa: 'GHI7J89', placa_externa: null, modelo: '', status: 'ativa', data_entrega: '2026-11-29T12:00:00Z' })).rejects.toThrow(/já está emprestado/)
    await expect(criarReserva(base, { os_numero: a, veiculo_reserva_placa: 'ABC1D23', placa_externa: null, modelo: '', status: 'ativa', data_entrega: '2026-11-29T12:00:00Z' })).rejects.toThrow(/próprio veículo/)
    await expect(desmobilizarVeiculo(base, 'GHI7J89', '2026-11-29', 'x')).rejects.toThrow(/emprestado/)
    await devolverReserva(base, r, '2026-11-30T12:00:00Z')
    expect(base.reservas.get(r)!.dados.status).toBe('encerrada')
    const r2 = await criarReserva(base, { os_numero: b, veiculo_reserva_placa: null, placa_externa: null, modelo: '', status: 'aguardando', data_entrega: null })
    await entregarReserva(base, r2, { veiculo_reserva_placa: null, placa_externa: 'XYZ9K88', modelo: 'Gol', data_entrega: '2026-11-29T13:00:00Z' })
    expect(base.reservas.get(r2)!.dados.status).toBe('ativa')
    await cancelarReserva(base, r2, 'não precisou')
    expect(base.reservas.get(r2)!.dados.status).toBe('cancelada')
  })

  it('desmobilizar exige OS fechadas; reativar volta a ativo', async () => {
    const { base } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    const n = await abrirOS(base, { veiculo_placa: 'ABC1D23', tipo: 'corretiva', descricao: 'Problema A', oficina_id: null, pacote_id: null, status: 'em_andamento', data_agendada: null, data_entrada: '2026-11-29T11:00:00Z', km_entrada: null, responsavel_acao: null, observacoes: '' })
    await expect(desmobilizarVeiculo(base, 'ABC1D23', '2026-11-29', 'fim')).rejects.toThrow(/OS abertas/)
    await aplicarMudancaStatusOS(base, n, 'concluida', { data_saida: '2026-11-29T14:00:00Z' }, '', base.ordens.get(n)!.meta.ultimo_evento_id)
    await desmobilizarVeiculo(base, 'ABC1D23', '2026-11-29', 'fim do contrato')
    expect(base.veiculos.get('ABC1D23')!.dados.status).toBe('desmobilizado')
    await expect(abrirOS(base, { veiculo_placa: 'ABC1D23', tipo: 'corretiva', descricao: 'Problema B', oficina_id: null, pacote_id: null, status: 'em_andamento', data_agendada: null, data_entrada: '2026-11-29T11:00:00Z', km_entrada: null, responsavel_acao: null, observacoes: '' })).rejects.toThrow()
    await reativarVeiculo(base, 'ABC1D23', 'voltou')
    expect(base.veiculos.get('ABC1D23')!.dados.status).toBe('ativo')
  })

  it('anexos: confere o tipo pelos bytes e remoção move para _removidos; comentários viram eventos', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23'))
    const n = await abrirOS(base, { veiculo_placa: 'ABC1D23', tipo: 'corretiva', descricao: 'Problema A', oficina_id: null, pacote_id: null, status: 'em_andamento', data_agendada: null, data_entrada: '2026-11-29T11:00:00Z', km_entrada: null, responsavel_acao: null, observacoes: '' })
    await expect(adicionarAnexo(base, n, 'virus.pdf', new TextEncoder().encode('MZ executável'))).rejects.toThrow(/não permitido/)
    const pdf = new TextEncoder().encode('%PDF-1.4 teste')
    expect(detectarTipoArquivo(pdf)?.tipo).toBe('application/pdf')
    await adicionarAnexo(base, n, 'orcamento.pdf', pdf)
    const anexo = base.ordens.get(n)!.dados.anexos[0]!
    expect(await lerAnexo(base, n, anexo.arquivo)).toEqual(pdf)
    await removerAnexo(base, n, anexo.arquivo)
    expect(base.ordens.get(n)!.dados.anexos).toHaveLength(0)
    expect(await adapter.existe(`manutencao/${n}/anexos/_removidos/${anexo.arquivo}`)).toBe(true)
    await comentarOS(base, n, 'Oficina pediu mais 2 dias')
    const hist = await base.lerHistorico('manutencao', n)
    expect(hist.some((e) => e.acao === 'comentario' && e.motivo === 'Oficina pediu mais 2 dias')).toBe(true)
    const os = base.ordens.get(n)!
    await expect(atualizarOS(base, { ...os.dados, status: 'concluida' }, os.meta.ultimo_evento_id)).rejects.toThrow(/mudança de status/)
    await atualizarOS(base, { ...os.dados, custo_reembolsavel_centavos: 12345 }, os.meta.ultimo_evento_id)
    expect(base.ordens.get(n)!.dados.custo_reembolsavel_centavos).toBe(12345)
  })
})

describe('cadastros', () => {
  it('mesclar duplicados atualiza os registros e cria alias', async () => {
    const { base } = await novaBase()
    await salvarItemCadastro(base, 'oficinas', { id: 'oficina-sol', nome: 'Oficina Sol', ativo: true })
    await salvarItemCadastro(base, 'oficinas', { id: 'oficina-sol-2', nome: 'Oficina Sol Norte', ativo: true })
    await expect(salvarItemCadastro(base, 'oficinas', { id: 'x-y-z', nome: 'oficina sol', ativo: true })).rejects.toThrow(/Já existe/)
    await criarVeiculo(base, veiculo('ABC1D23'))
    const n = await abrirOS(base, { veiculo_placa: 'ABC1D23', tipo: 'corretiva', descricao: 'Problema A', oficina_id: 'oficina-sol-2', pacote_id: null, status: 'em_andamento', data_agendada: null, data_entrada: '2026-11-29T11:00:00Z', km_entrada: null, responsavel_acao: null, observacoes: '' })
    expect(usosDoCadastro(base, 'oficinas', 'oficina-sol-2')).toBe(1)
    expect(await mesclarCadastro(base, 'oficinas', 'oficina-sol-2', 'oficina-sol')).toBe(1)
    expect(base.ordens.get(n)!.dados.oficina_id).toBe('oficina-sol')
    expect(base.cadastros.oficinas.itens.map((i) => i.id)).toEqual(['oficina-sol'])
    expect(base.aliases.some((a) => a.valor_original === 'Oficina Sol Norte' && a.id_destino === 'oficina-sol')).toBe(true)
    expect((await base.lerHistoricoCadastro('oficinas')).length).toBeGreaterThanOrEqual(3)
  })
  it('versão do cadastro impede sobrescrever alteração de outro usuário', async () => {
    const { base, adapter } = await novaBase()
    const outra = new BaseDados(adapter, agora)
    await outra.carregar()
    await salvarItemCadastro(base, 'bases', { id: 'base-a', nome: 'Base A', ativo: true })
    await expect(salvarItemCadastro(outra, 'bases', { id: 'base-b', nome: 'Base B', ativo: true })).rejects.toThrow(/Outra pessoa/)
    await salvarItemCadastro(outra, 'bases', { id: 'base-b', nome: 'Base B', ativo: true })
    expect(outra.cadastros.bases.itens).toHaveLength(2)
  })
})

describe('backup', () => {
  it('backup diário, consulta e restauração', async () => {
    const { base, adapter } = await novaBase()
    await criarVeiculo(base, veiculo('ABC1D23', { observacoes: 'original' }))
    relogio = new Date('2026-11-30T15:00:00Z')
    expect(await backupDiario(adapter, relogio)).toBe('backups/2026-11-30.zip')
    expect(await backupDiario(adapter, relogio)).toBeNull()
    const zip = await gerarBackupZip(adapter)
    const consulta = adapterDeBackup(zip, 'b.zip')
    const ro = new BaseDados(consulta, agora)
    await ro.carregar()
    expect(ro.somenteLeitura).toBe(true)
    expect(ro.veiculos.get('ABC1D23')!.dados.observacoes).toBe('original')
    const r = base.veiculos.get('ABC1D23')!
    await atualizarVeiculo(base, { ...r.dados, observacoes: 'mudou' }, r.meta.ultimo_evento_id)
    const res = await restaurarBackup(adapter, zip, relogio)
    expect(res.arquivos).toBeGreaterThan(5)
    const restaurada = new BaseDados(adapter, agora)
    await restaurada.carregar()
    await restaurada.reconstruirTudo()
    // o atual.json volta ao do backup; o evento "mudou" continua no histórico (nada se perde)
    expect((await listarRecursivo(adapter, 'inventario/ABC1D23/historico')).length).toBe(2)
    expect(() => adapterDeBackup(new Uint8Array([1, 2, 3]), 'x')).toThrow(/ZIP/)
  })
})
