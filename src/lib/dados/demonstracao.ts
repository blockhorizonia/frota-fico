import type { BaseDados } from './base'
import type { ItemCadastro, LinhaTelemetria, TipoCadastro, Usuario, Veiculo } from '../esquemas'
import { dataComHoraBrasilia, hojeBrasilia } from '../regras/datas'
import { abrirOS, aplicarMudancaStatusOS, criarReserva, criarVeiculo, veiculoVazio } from '../servicos/operacoes'

/**
 * Dados FICTÍCIOS para o modo demonstração (nomes e placas inventados).
 * Nada aqui representa pessoas ou veículos reais.
 */

function gerador(semente: number): () => number {
  let s = semente
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const LETRAS = 'ABCDEFGHJKLMNPRSTUVWXYZ'

export async function popularDemonstracao(base: BaseDados): Promise<void> {
  const r = gerador(42)
  const escolher = <T,>(lista: T[]): T => lista[Math.floor(r() * lista.length)]!
  const hoje = base.agora()

  const usuarios: Usuario[] = [
    { id: 'u-admin-demo', nome: 'Gestor Demonstração', perfil: 'admin', gerencia_ids: [], ativo: true },
    { id: 'u-fiscal-ana', nome: 'Ana Fiscal (exemplo)', perfil: 'fiscal', gerencia_ids: [], ativo: true },
    { id: 'u-fiscal-bruno', nome: 'Bruno Fiscal (exemplo)', perfil: 'fiscal', gerencia_ids: [], ativo: true },
    { id: 'u-fiscal-carla', nome: 'Carla Fiscal (exemplo)', perfil: 'fiscal', gerencia_ids: [], ativo: true },
    { id: 'u-gerente-demo', nome: 'Gerente Exemplo', perfil: 'gerente', gerencia_ids: ['implantacao'], ativo: true },
  ]
  base.definirAutor({ id: 'u-admin-demo', nome: 'Gestor Demonstração' })
  await base.salvarUsuarios(usuarios, 'Usuários de demonstração')

  const cad: Partial<Record<TipoCadastro, ItemCadastro[]>> = {
    locadoras: ['Locadora Alfa', 'Locadora Beta', 'Locadora Gama'].map((n, i) => ({ id: `loc-${i + 1}`, nome: n, ativo: true })),
    oficinas: ['Oficina Centro', 'Auto Mecânica Norte', 'Pneus & Cia', 'Diesel Serviços'].map((n, i) => ({ id: `ofi-${i + 1}`, nome: n, cidade: 'Cidade Exemplo', ativo: true })),
    gerencias: ['Implantação', 'Infraestrutura', 'Topografia', 'Qualidade'].map((n) => ({ id: n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), nome: n, ativo: true })),
    pessoas: ['Pessoa Exemplo 1', 'Pessoa Exemplo 2', 'Pessoa Exemplo 3', 'Pessoa Exemplo 4', 'Pessoa Exemplo 5', 'Pessoa Exemplo 6'].map((n, i) => ({
      id: `pes-${i + 1}`,
      nome: n,
      ativo: true,
    })),
    bases: ['Base Norte', 'Base Sul', 'Base Leste'].map((n, i) => ({ id: `base-${i + 1}`, nome: n, uf: 'GO', ativo: true })),
    categorias: ['SUV 4x2', 'SUV 4x4', 'Caminhonete 4x4'].map((n, i) => ({ id: `cat-${i + 1}`, nome: n, ativo: true })),
    modelos: [
      { id: 'duster', nome: 'Duster', intervalo_preventiva_km: 10000, ativo: true },
      { id: 'renegade', nome: 'Renegade', intervalo_preventiva_km: 12000, ativo: true },
      { id: 'hilux', nome: 'Hilux', intervalo_preventiva_km: 10000, ativo: true },
      { id: 'ranger', nome: 'Ranger', intervalo_preventiva_km: 10000, ativo: true },
    ],
  }
  for (const [tipo, itens] of Object.entries(cad) as [TipoCadastro, ItemCadastro[]][]) {
    await base.salvarCadastro(tipo, [...base.cadastros[tipo].itens, ...itens], 'Dados de demonstração', base.cadastros[tipo].versao)
  }

  const placas: string[] = []
  for (let i = 0; i < 24; i++) {
    const placa = `${escolher([...LETRAS])}${escolher([...LETRAS])}${escolher([...LETRAS])}${Math.floor(r() * 10)}${escolher([...LETRAS])}${String(Math.floor(r() * 100)).padStart(2, '0')}`
    if (placas.includes(placa)) continue
    placas.push(placa)
    const diasMob = Math.floor(r() * 820) + 60
    const mob = new Date(hoje.getTime() - diasMob * 86_400_000)
    const kmBase = 20_000 + Math.floor(r() * 100_000)
    const modelo = escolher(['duster', 'renegade', 'hilux', 'ranger'])
    const v: Veiculo = {
      ...veiculoVazio(placa),
      status: i === 23 ? 'desmobilizado' : i === 22 ? 'reserva' : 'ativo',
      projeto_id: 'fico',
      locadora_id: escolher(['loc-1', 'loc-2', 'loc-3']),
      gerencia_id: escolher(['implantacao', 'infraestrutura', 'topografia', 'qualidade']),
      gerente_geral_id: escolher(['pes-1', 'pes-2']),
      gerente_direto_id: escolher(['pes-3', 'pes-4', 'pes-5']),
      responsavel_direto_id: escolher(['pes-6', null]),
      fiscal_usuario_id: escolher(['u-fiscal-ana', 'u-fiscal-bruno', 'u-fiscal-carla']),
      categoria_id: modelo === 'hilux' || modelo === 'ranger' ? 'cat-3' : escolher(['cat-1', 'cat-2']),
      combustivel_id: modelo === 'hilux' || modelo === 'ranger' ? 'diesel' : 'flex',
      modelo_id: modelo,
      tipo_cartao_id: escolher(['amarelo', 'vermelho', 'verde', 'azul']),
      regional_id: escolher(['reg-01', 'reg-02']),
      pacote_ids: [escolher(['pacote-1', 'pacote-3', 'pacote-5', 'pacote-6'])],
      base_id: escolher(['base-1', 'base-2', 'base-3']),
      data_mobilizacao: mob.toISOString().slice(0, 10),
      data_desmobilizacao: i === 23 ? hojeBrasilia(new Date(hoje.getTime() - 20 * 86_400_000)) : null,
      km_ultima_preventiva: kmBase - Math.floor(r() * 11_000),
      contrato_locadora_numero: `CT-${1000 + i}`,
      valor_mensal_centavos: escolher([277404, 439151, 604654]),
      observacoes: '',
    }
    await criarVeiculo(base, v)
    // telemetria dos últimos 45 dias
    const linhas: LinhaTelemetria[] = []
    let odo = kmBase
    for (let d = 45; d >= 1; d--) {
      const data = hojeBrasilia(new Date(hoje.getTime() - d * 86_400_000))
      const km = r() < 0.2 ? 0 : Math.floor(r() * 260)
      linhas.push({
        placa,
        data,
        km_percorridos: km,
        odometro_inicial: odo,
        odometro_final: odo + km,
        segundos_conducao: km * 90,
        segundos_parado: 86_400 - km * 90,
        segundos_parado_motor_ligado: Math.floor(r() * 2400),
        importacao_id: 'demonstracao',
      })
      odo += km
    }
    if (i !== 23) await base.salvarTelemetria(linhas, 'demonstracao')
  }

  // ordens de serviço: histórico concluído + algumas abertas em cada faixa de SLA
  const ativos = placas.slice(0, 20)
  for (let k = 0; k < 40; k++) {
    const placa = escolher(ativos)
    const dias = 20 + Math.floor(r() * 300)
    const entrada = new Date(hoje.getTime() - dias * 86_400_000)
    const numero = await abrirOS(base, {
      veiculo_placa: placa,
      tipo: escolher(['corretiva', 'corretiva', 'preventiva', 'preventiva_corretiva']),
      descricao: escolher(['Troca de pastilhas de freio', 'Barulho na suspensão dianteira', 'Revisão preventiva 60 mil km', 'Ar-condicionado sem gelar', 'Troca de pneus']),
      oficina_id: escolher(['ofi-1', 'ofi-2', 'ofi-3', 'ofi-4']),
      pacote_id: null,
      status: 'em_andamento',
      data_agendada: null,
      data_entrada: entrada.toISOString(),
      km_entrada: null,
      responsavel_acao: 'locadora',
      observacoes: '',
    })
    const os = base.ordens.get(numero)!
    const saida = new Date(entrada.getTime() + (12 + Math.floor(r() * 140)) * 3_600_000)
    await aplicarMudancaStatusOS(base, numero, 'concluida', { data_saida: saida.toISOString(), registrarPreventiva: false }, 'Serviço concluído', os.meta.ultimo_evento_id)
  }
  const horas = [10, 50, 80, 130, 200]
  for (let k = 0; k < horas.length; k++) {
    const placa = ativos[k]!
    const numero = await abrirOS(base, {
      veiculo_placa: placa,
      tipo: 'corretiva',
      descricao: escolher(['Motor falhando em marcha lenta', 'Luz de injeção acesa', 'Vazamento de óleo', 'Problema elétrico no painel', 'Embreagem patinando']),
      oficina_id: escolher(['ofi-1', 'ofi-2', 'ofi-4']),
      pacote_id: null,
      status: k === 3 ? 'aguardando_peca' : 'em_andamento',
      data_agendada: null,
      data_entrada: new Date(hoje.getTime() - horas[k]! * 3_600_000).toISOString(),
      km_entrada: null,
      responsavel_acao: 'locadora',
      observacoes: '',
    })
    if (k === 1) {
      await criarReserva(base, { os_numero: numero, veiculo_reserva_placa: placas[22]!, placa_externa: null, modelo: '', status: 'ativa', data_entrega: new Date(hoje.getTime() - 40 * 3_600_000).toISOString() })
    }
  }
  await abrirOS(base, {
    veiculo_placa: ativos[8]!,
    tipo: 'preventiva',
    descricao: 'Revisão preventiva agendada',
    oficina_id: 'ofi-1',
    pacote_id: null,
    status: 'agendada',
    data_agendada: dataComHoraBrasilia(hojeBrasilia(new Date(hoje.getTime() + 3 * 86_400_000)), 8),
    data_entrada: null,
    km_entrada: null,
    responsavel_acao: 'locadora',
    observacoes: '',
  })
  await base.salvarIndices()
}
