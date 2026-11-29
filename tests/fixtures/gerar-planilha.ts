/**
 * Gera uma planilha FICTÍCIA com a mesma estrutura da Rev 06 (abas, colunas e "sujeiras" reais:
 * maiúsculas/minúsculas, acentos, pacotes em texto livre, OS "Concluída" sem saída, placa fora do inventário,
 * coluna de senha preenchida). Nenhum dado real.
 */
import { gerarXlsx } from '../../src/lib/importacao/xlsx'

/** Data → número serial do Excel. */
export function serial(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25569)
}

export const SENHA_FICTICIA = 'SENHA-FICTICIA-9988'

export const ESPERADO = {
  veiculosInventario: 12,
  veiculosForaInventario: 1,
  ordens: 14,
  abertas: 3,
  agendadas: 1,
  desmobilizados: 1,
}

export function gerarPlanilhaFicticia(): Uint8Array {
  const inv = [
    // A Status, B, C, D Reserva, E Mob, F Desmob, G, H, I Projeto, J Locadora, K Gerência, L Ger.Geral, M Ger.Direto, N Responsável, O Categoria, P Comb, Q Modelo, R Placa, S Card, T, U, V KM prev, W, X, Y Regional, Z Pacotes, AA Fiscal, AB Contrato, AC Valor, AD Base, AE Obs, AF Senha
    ['Ativo', null, null, null, serial('2024-05-29'), null, null, null, 'FICO', 'Locadora Alfa', 'Implantação', 'Gerente Geral Um', 'Gerente Direto Um', 'Usuário Um', 'SUV 4x2', 'FLEX', 'Duster', 'AAA1A11', 'Amarelo', null, null, 100845, null, null, 'Reg 01', '1, 2 3 e super', 'Fiscal Exemplo Um', 'CT-1', 2774.04, 'Alto Exemplo', 'Avaliar veículo', SENHA_FICTICIA],
    ['Em Manutenção', null, null, 'Reserva indisponivel', serial('2024-09-23'), null, null, null, 'FICO', 'Locadora Beta', 'Infraestrutura', 'Gerente Geral Dois', 'Gerente Direto Dois', 'Usuário Dois', 'Caminhonete 4X4', 'Diesel', 'Hilux', 'AAA1A12', 'Reserva', null, null, 102250, null, null, 'Todos os Pacotes', 'Todos os pacotes', 'Fiscal Exemplo Dois', null, 6046.54, 'Base Crixás', null, SENHA_FICTICIA],
    ['Reserva', null, null, null, null, null, null, null, 'FICO', 'Locadora Beta', 'Infraestrutura', 'Gerente Geral Dois', 'Gerente Direto Dois', 'A definir', '89728km', 'Diesel', 'Hilux', 'AAA1A13', 'Reserva', null, null, 89728, null, null, 'Reg 02', 5, 'Fiscal Exemplo Dois', null, null, 'Base Crixas', null, null],
    ['Desmobilizado', null, null, null, serial('2023-12-21'), null, null, null, 'FICO', 'Locadora Alfa', 'Topografia', 'Gerente Geral Um', 'Gerente Direto Três', 'Fulano ( Desmob)', 'SUV 4x4', 'Flex', 'Renegade', 'AAA1A14', 'Amarelo', null, null, 181328, null, null, 'Reg 02', 6, 'Desmob', null, 4391.51, 'Base Crixás', null, null],
    ['Ativo', null, null, null, serial('2023-08-11'), null, null, null, 'FICO', 'Locadora Gama', 'Topografia', 'Gerente Geral Um', 'Gerente Direto Três', 'Usuário Cinco', 'SUV 4X2', 'FLEX', 'Duster', 'AAA1A15', 'Vermelho', null, null, 85300, null, null, 'Reg 01', 3, 'Fiscal Exemplo Um', null, 2774.04, 'Alto Exemplo', null, null],
    ['Ativo', null, null, null, serial('2025-02-10'), null, null, null, 'FICO', 'Locadora Gama', 'Qualidade', 'Gerente Geral Dois', 'Gerente Direto Dois', 'Usuário Seis', 'SUV 4x2', 'Hibrid', 'Renegade', 'AAA1A16', 'Verde', null, null, 30000, null, null, 'Reg 02', '7 e 8', 'Fiscal Exemplo Três', null, 3100, 'Base Norte', null, null],
    ['Ativo Coletivo', null, null, null, serial('2025-06-01'), null, null, null, 'FICO', 'Locadora Alfa', 'S & S', 'Gerente Geral Um', 'Gerente Direto Um', 'Usuário Sete', 'Minivan', 'Flex', 'Spin', 'AAA1A17', 'Coletivo', null, null, 15000, null, null, 'Reg 01', 4, 'Fiscal Exemplo Três', null, 2500, 'Base Norte', null, null],
    ['Ativo', null, null, null, serial('2024-01-15'), null, null, null, 'FICO', 'Locadora Alfa', 'Implantação ', 'Gerente Geral Um', 'Gerente Direto Um', 'Usuário Oito', 'Caminhonete 4x4', 'Diesel', 'S-10', 'AAA1A18', 'Azul', null, null, 60000, null, null, 'Reg 01', '1,2,3', 'Fiscal Exemplo Um', null, 5000, 'Nova Exemplo', null, null],
    ['Ativo', null, null, null, serial('2024-03-15'), null, null, null, 'FICO', 'Locadora Beta', 'Implantação', 'Gerente Geral Um', 'Gerente Direto Um', 'Usuário Nove', 'Caminhonete 4x4', 'Diesel', 'S10', 'AAA1A19', 'Azul', null, null, 70000, null, null, 'Reg 02', 8, 'Fiscal Exemplo Dois', null, 5000, 'nova exemplo', null, null],
    ['Ativo', null, null, null, serial('2025-09-01'), null, null, null, 'FICO', 'Locadora Beta', 'Qualidade', 'Gerente Geral Dois', 'Gerente Direto Dois', 'Usuário Dez', 'SUV 4x2', 'Flex', 'Duster', 'AAA1A20', 'Verde', null, null, 9000, null, null, 'Reg 02', 5, 'Fiscal Exemplo Três', null, 2774.04, 'Base Norte', null, null],
    ['Em Manutenção', null, null, null, serial('2025-01-01'), null, null, null, 'FICO', 'Locadora Gama', 'Implantação', 'Gerente Geral Dois', 'Gerente Direto Dois', 'Usuário Onze', 'SUV 4x2', 'Flex', 'Duster', 'AAA1A21', 'Amarelo', null, null, 40000, null, null, 'Reg 01', 2, 'Fiscal Exemplo Um', null, 2774.04, 'Alto Exemplo', null, null],
    [null, null, null, null, null, null, null, null, 'FICO', 'Locadora Gama', 'Qualidade', null, null, null, 'SUV 4x2', 'Flex', 'Duster', 'aaa-1a22', 'Amarelo', null, null, null, null, null, null, null, 'Fiscal Exemplo Três', null, null, 'Base Norte', null, null],
  ]
  const cabInv = ['Status', 'Data Manutenção', 'Quant. Dias sem carros', 'Reserva', 'Data Mobilização', 'Data de Desmobilização', 'Dias veículos ativos', 'Status para troca', 'Projeto', 'Locadora', 'Gerência', 'Gerente Geral', 'Gerente Direto', 'Responsável Direto', 'Categoria', 'Combustivel', 'Modelo / Veículo', 'Placa', 'Tipo de Card', 'KM Atual', 'Data Ultimo Report', 'KM última preventiva', 'Km base para preventiva', 'Status Preventiva', 'Regional', 'Pacote(s)', 'Fiscal', 'Nº Contrato Locadora', 'Valor Mensal Aluguel (R$)', 'Base', 'Observações', 'Senha Cartão Veloe']

  const cabMan = ['OS', 'Placa', 'Locadora', 'Tipo\n(Prev/Corr)', 'Descrição do Problema', 'Pacote', 'Oficina Autorizada', 'Fiscal', 'Data Entrada\nOficina', 'KM Atual', 'Prazo SLA\n(96h = +4 dias)', 'Data Saída\nReal', 'Status', 'Dias em\nAberto', '⚠️ Alerta SLA', 'Data Entrada', 'Placa', 'Modelo', 'Data Devolução', 'Status Reserva', 'Local de atuação', 'Custo Reembolsável\n(R$)', 'Observações', 'Ação']
  const os = (n: string | null, placa: string, tipo: string, desc: string, pac: string | number, oficina: string, entrada: string | null, saida: string | null, status: string, extra: Partial<Record<number, string | number>> = {}) => {
    const linha: (string | number | null)[] = [n, placa, 'Locadora Alfa', tipo, desc, pac, oficina, null, entrada ? serial(entrada) : null, null, null, saida ? serial(saida) : null, status, null, null, null, null, null, null, null, null, null, null, null]
    for (const [i, v] of Object.entries(extra)) linha[Number(i)] = v ?? null
    return linha
  }
  const man = [
    os('MAN-001', 'AAA1A11', 'Preventiva e Corretiva', 'Preventiva 60 mil,\n* Barulho no ar\n* Para-choque solto', 6, 'Oficina Exemplo', '2025-09-02', '2025-09-04', 'Concluída', { 21: 1800 }),
    os('MAN-002', 'AAA1A15', 'Corretiva', 'Pane elétrica no painel', 1, 'oficina exemplo', '2025-10-05', '2025-10-08', 'Concluída', { 21: 650 }),
    os(null, 'AAA1A16', 'Corretiva', 'NÃO LIGA ', 1, 'Mecânica Teste', '2026-01-17', '2026-02-10', 'Concluída'),
    os(null, 'AAA1A16', 'Corretiva', 'TROCAR PALHETA', 'TODOS', 'MECÂNICA TESTE', '2026-03-17', '2026-03-17', 'Concluída'),
    os(null, 'AAA1A15', 'Preventiva', 'Revisão 40 mil', 3, 'Oficina Exemplo', '2026-05-22', null, 'Concluída'),
    os(null, 'AAA1A18', 'Corretiva', 'Troca de pneus', 1, 'Pneus Teste', '2026-06-25', '2026-06-22', 'Concluída'),
    os(null, 'AAA1A12', 'Corretiva', 'Luz de injeção acesa', 7, 'Diesel Teste', '2026-11-20', null, 'Em Andamento', { 15: serial('2026-11-21'), 16: 'AAA1A13', 17: 'Hilux', 19: 'Ativo' }),
    os(null, 'AAA1A21', 'Corretiva', 'Barulho na suspensão', 2, 'Oficina Exemplo', '2026-11-27', null, 'Em Andamento'),
    os(null, 'AAA1A20', 'Corretiva', 'Ar-condicionado', 5, 'Oficina Exemplo', '2026-11-10', '2026-11-16', 'Em Andamento'),
    os(null, 'AAA1A19', 'Preventiva', 'Revisão agendada', 8, 'Oficina Exemplo', null, null, 'Agendado'),
    os(null, 'ZZZ9Z99', 'Corretiva', 'Veículo antigo já devolvido', 1, 'Oficina Exemplo', '2025-03-11', '2025-03-15', 'Concluída'),
    os(null, 'AAA1A11', null as unknown as string, 'Sem tipo informado', 1, 'Oficina Exemplo', '2026-02-01', '2026-02-03', 'Concluída'),
    os(null, 'AAA1A17', 'Corretiva', 'Porta lateral', 4, 'Oficina Exemplo', '2026-11-25', null, 'Em Andamento', { 15: serial('2026-11-25'), 16: 'BBB2B22', 17: 'Gol', 19: 'Ativo' }),
    os(null, 'AAA1A11', 'Corretiva', 'OS antiga com ano trocado', 6, 'Oficina Exemplo', '2025-01-05', '2026-01-08', 'Concluída'),
  ]

  const cabKm = ['PLACA', 'NOME', 'TIPO', 'DATA', 'KMS. PERCORRIDOS', 'PRIMER ODOMETRO', 'ULTIMO ODOMETRO', 'HRS. CONDUCCION', 'HRS. PARADO', 'HRS. PARADO COM MOTOR LIGADO']
  const km: (string | number | null)[][] = []
  let odo = 109_000
  for (let d = 1; d <= 20; d++) {
    const dia = `2026-11-${String(d).padStart(2, '0')}`
    const k = d % 6 === 0 ? 0 : 120 + d
    km.push(['AAA1A11', 'VALE', 'Automóvel', serial(dia), k, odo, odo + k, k ? 0.2342824074 : '-', 0.7, k ? '0:22:15' : '-'])
    odo += k
  }
  km.push(['AAA1A15', 'VALE', 'Automóvel', serial('2026-11-20'), 50, 95_340, 95_338, 0.1, 0.8, '-'])

  return gerarXlsx([
    { nome: '📊 DASHBOARD', cabecalho: ['GESTÃO DE FROTA — PAINEL EXECUTIVO'], linhas: [] },
    { nome: '01_INVENTÁRIO', cabecalho: cabInv, linhas: inv },
    { nome: '02_MANUTENÇÃO', linhasAntes: [['🔧 CONTROLE DE MANUTENÇÃO'], ['LEGENDA:']], cabecalho: cabMan, linhas: man },
    { nome: 'FISCAIS', linhasAntes: [[null, 'Fiscais']], cabecalho: [], linhas: [] },
    { nome: 'KM Atual', cabecalho: cabKm, linhas: km },
  ])
}
