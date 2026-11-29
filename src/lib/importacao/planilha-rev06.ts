import type { Aba, ValorCelula } from './xlsx'
import type { StatusOS, StatusReserva, StatusVeiculo, TipoCadastro, TipoOS } from '../esquemas'
import { chaveTexto } from '../regras/texto'
import { normalizarPlaca, placaValida } from '../regras/placa'
import { hojeBrasilia, interpretarData } from '../regras/datas'
import { interpretarPacotes } from '../regras/pacotes'
import { paraCentavos } from '../regras/formatos'
import { lerTelemetria, type ResultadoTelemetria } from './telemetria'
import type { ValorEncontrado } from './normalizacao'

/* ------------------------------------------------------------------ tipos */

export interface ProblemaImportacao {
  nivel: 'erro' | 'aviso' | 'info'
  aba: string
  linha: number | null
  coluna: string | null
  valor: string | null
  motivo: string
}

export interface VeiculoBruto {
  linha: number
  placa: string
  status: StatusVeiculo
  reservaPlaca: string | null
  reservaSituacao: 'veiculo_temporario' | 'reserva_indisponivel' | null
  dataMobilizacao: string | null
  dataDesmobilizacao: string | null
  projeto: string | null
  locadora: string | null
  gerencia: string | null
  gerenteGeral: string | null
  gerenteDireto: string | null
  responsavel: string | null
  categoria: string | null
  combustivel: string | null
  modelo: string | null
  tipoCartao: string | null
  kmUltimaPreventiva: number | null
  regional: string | null
  atendeTodasRegionais: boolean
  pacotes: string[]
  todosPacotes: boolean
  fiscal: string | null
  contrato: string | null
  valorCentavos: number | null
  base: string | null
  observacoes: string
}

export interface ReservaBruta {
  placa: string | null
  modelo: string | null
  dataEntrega: string | null
  dataDevolucao: string | null
  status: StatusReserva
}

export interface OSBruta {
  linha: number
  numeroOriginal: string | null
  placa: string
  locadora: string | null
  tipo: TipoOS
  descricao: string
  pacote: string | null
  oficina: string | null
  dataEntrada: string | null
  kmEntrada: number | null
  dataSaida: string | null
  status: StatusOS
  custoCentavos: number | null
  observacoes: string
  responsavelAcao: 'locadora' | 'vale' | null
  reserva: ReservaBruta | null
}

export interface AnalisePlanilha {
  veiculos: VeiculoBruto[]
  /** placas que aparecem só na aba de manutenção: viram veículos desmobilizados para não perder o histórico */
  veiculosForaInventario: { placa: string; locadora: string | null; ordens: number }[]
  ordens: OSBruta[]
  telemetria: ResultadoTelemetria | null
  fiscais: string[]
  valores: Record<TipoCadastro, ValorEncontrado[]>
  problemas: ProblemaImportacao[]
  colunasDescartadas: string[]
  abasLidas: string[]
}

/* ------------------------------------------------------------------ colunas */

type Celulas = Map<string, ValorCelula>

interface DefColuna {
  letra: string
  cabecalho: RegExp
}

function mapearColunas<K extends string>(
  cab: Celulas | undefined,
  defs: Record<K, DefColuna>,
  aba: string,
  problemas: ProblemaImportacao[],
): Record<K, string | null> {
  const resultado = {} as Record<K, string | null>
  for (const [campo, def] of Object.entries(defs) as [K, DefColuna][]) {
    const naLetra = cab?.get(def.letra)
    if (naLetra !== undefined && def.cabecalho.test(chaveTexto(String(naLetra)))) {
      resultado[campo] = def.letra
      continue
    }
    let achada: string | null = null
    for (const [letra, valor] of cab ?? []) {
      if (def.cabecalho.test(chaveTexto(String(valor)))) {
        achada = letra
        break
      }
    }
    resultado[campo] = achada
    if (!achada) problemas.push({ nivel: 'aviso', aba, linha: null, coluna: def.letra, valor: null, motivo: `Coluna "${campo}" não encontrada` })
    else if (achada !== def.letra) problemas.push({ nivel: 'info', aba, linha: null, coluna: achada, valor: null, motivo: `Coluna "${campo}" encontrada em ${achada} (esperada em ${def.letra})` })
  }
  return resultado
}

const COLS_INVENTARIO = {
  status: { letra: 'A', cabecalho: /^status$/ },
  reserva: { letra: 'D', cabecalho: /^reserva$/ },
  mobilizacao: { letra: 'E', cabecalho: /mobiliza/ },
  desmobilizacao: { letra: 'F', cabecalho: /desmobiliza/ },
  projeto: { letra: 'I', cabecalho: /^projeto/ },
  locadora: { letra: 'J', cabecalho: /^locadora/ },
  gerencia: { letra: 'K', cabecalho: /^gerencia/ },
  gerenteGeral: { letra: 'L', cabecalho: /gerente geral/ },
  gerenteDireto: { letra: 'M', cabecalho: /gerente direto/ },
  responsavel: { letra: 'N', cabecalho: /responsavel/ },
  categoria: { letra: 'O', cabecalho: /^categoria/ },
  combustivel: { letra: 'P', cabecalho: /^combust/ },
  modelo: { letra: 'Q', cabecalho: /modelo|veiculo/ },
  placa: { letra: 'R', cabecalho: /^placa/ },
  tipoCartao: { letra: 'S', cabecalho: /card|cartao/ },
  kmPreventiva: { letra: 'V', cabecalho: /ultima preventiva/ },
  regional: { letra: 'Y', cabecalho: /^regional/ },
  pacotes: { letra: 'Z', cabecalho: /^pacote/ },
  fiscal: { letra: 'AA', cabecalho: /^fiscal/ },
  contrato: { letra: 'AB', cabecalho: /contrato/ },
  valor: { letra: 'AC', cabecalho: /valor/ },
  base: { letra: 'AD', cabecalho: /^base/ },
  observacoes: { letra: 'AE', cabecalho: /^observa/ },
} satisfies Record<string, DefColuna>

const COLS_MANUTENCAO = {
  os: { letra: 'A', cabecalho: /^os$/ },
  placa: { letra: 'B', cabecalho: /^placa/ },
  locadora: { letra: 'C', cabecalho: /^locadora/ },
  tipo: { letra: 'D', cabecalho: /^tipo/ },
  descricao: { letra: 'E', cabecalho: /descri/ },
  pacote: { letra: 'F', cabecalho: /^pacote/ },
  oficina: { letra: 'G', cabecalho: /oficina/ },
  entrada: { letra: 'I', cabecalho: /entrada/ },
  km: { letra: 'J', cabecalho: /^km/ },
  saida: { letra: 'L', cabecalho: /saida/ },
  status: { letra: 'M', cabecalho: /^status$/ },
  resEntrada: { letra: 'P', cabecalho: /entrada/ },
  resPlaca: { letra: 'Q', cabecalho: /^placa/ },
  resModelo: { letra: 'R', cabecalho: /^modelo/ },
  resDevolucao: { letra: 'S', cabecalho: /devolu/ },
  resStatus: { letra: 'T', cabecalho: /status reserva/ },
  custo: { letra: 'V', cabecalho: /custo/ },
  observacoes: { letra: 'W', cabecalho: /^observa/ },
  acao: { letra: 'X', cabecalho: /^acao/ },
} satisfies Record<string, DefColuna>

/* ------------------------------------------------------------------ auxiliares */

function texto(v: ValorCelula | undefined): string | null {
  if (v === null || v === undefined) return null
  const t = String(v).replace(/\s+/g, ' ').trim()
  return t === '' || t === '-' ? null : t
}

function textoLongo(v: ValorCelula | undefined): string {
  if (v === null || v === undefined) return ''
  return String(v).replace(/\r\n?/g, '\n').trim()
}

function inteiro(v: ValorCelula | undefined): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return Math.round(v)
  if (typeof v === 'string') {
    const n = Number(v.replace(/\./g, '').replace(',', '.').replace(/km/i, '').trim())
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
  }
  return null
}

const STATUS_VEICULO_MAPA: Record<string, StatusVeiculo> = {
  ativo: 'ativo',
  'ativo coletivo': 'ativo_coletivo',
  'em manutencao': 'em_manutencao',
  reserva: 'reserva',
  'em desmobilizacao': 'em_desmobilizacao',
  desmobilizado: 'desmobilizado',
}

const PESSOA_IGNORAR = /definir|desmob|^-$|^n\/?a$|^sem$/

/* ------------------------------------------------------------------ análise */

export const ABAS_IGNORADAS = ['📊 DASHBOARD', '03_HISTORICO MANUTENÇÃO', 'ACUMUL KM-MÊS', 'plan 1', 'DATA']

export function analisarPlanilha(abas: Aba[]): AnalisePlanilha {
  const problemas: ProblemaImportacao[] = []
  const valores = {} as Record<TipoCadastro, Map<string, ValorEncontrado>>
  const contar = (tipo: TipoCadastro, valor: string | null) => {
    if (!valor) return
    const mapa = (valores[tipo] ??= new Map())
    const existente = mapa.get(valor)
    if (existente) existente.quantidade += 1
    else mapa.set(valor, { original: valor, quantidade: 1 })
  }
  const pegar = (nome: string) => abas.find((a) => chaveTexto(a.nome) === chaveTexto(nome))
  const abasLidas: string[] = []

  /* ---------- inventário */
  const inv = pegar('01_INVENTÁRIO')
  const veiculos: VeiculoBruto[] = []
  const colunasDescartadas: string[] = []
  if (!inv) problemas.push({ nivel: 'erro', aba: '01_INVENTÁRIO', linha: null, coluna: null, valor: null, motivo: 'Aba não encontrada' })
  else {
    abasLidas.push(inv.nome)
    const cab = inv.linhas.get(1)
    for (const [letra, valor] of cab ?? []) {
      if (/senha/.test(chaveTexto(String(valor)))) colunasDescartadas.push(`${letra} (${String(valor)})`)
    }
    const c = mapearColunas(cab, COLS_INVENTARIO, inv.nome, problemas)
    const placasVistas = new Set<string>()
    const linhasOrdenadas = [...inv.linhas.keys()].filter((n) => n > 1).sort((a, b) => a - b)
    for (const n of linhasOrdenadas) {
      const L = inv.linhas.get(n)!
      const g = (k: keyof typeof c) => (c[k] ? L.get(c[k]!) : undefined)
      const placaBruta = texto(g('placa'))
      if (!placaBruta) continue
      const placa = normalizarPlaca(placaBruta)
      if (!placaValida(placa)) {
        problemas.push({ nivel: 'erro', aba: inv.nome, linha: n, coluna: c.placa, valor: placaBruta, motivo: 'Placa fora do padrão — linha ignorada' })
        continue
      }
      if (placasVistas.has(placa)) {
        problemas.push({ nivel: 'erro', aba: inv.nome, linha: n, coluna: c.placa, valor: placa, motivo: 'Placa repetida no inventário — mantida só a primeira' })
        continue
      }
      placasVistas.add(placa)

      const statusTexto = texto(g('status'))
      let status = statusTexto ? STATUS_VEICULO_MAPA[chaveTexto(statusTexto)] : undefined
      if (!status) {
        problemas.push({ nivel: 'aviso', aba: inv.nome, linha: n, coluna: c.status, valor: statusTexto, motivo: 'Status vazio ou desconhecido — importado como "Ativo"; revise' })
        status = 'ativo'
      }

      const reservaTexto = texto(g('reserva'))
      let reservaPlaca: string | null = null
      let reservaSituacao: VeiculoBruto['reservaSituacao'] = null
      if (reservaTexto) {
        const k = chaveTexto(reservaTexto)
        if (placaValida(reservaTexto)) reservaPlaca = normalizarPlaca(reservaTexto)
        else if (k.includes('tempor')) reservaSituacao = 'veiculo_temporario'
        else if (k.includes('indispon')) reservaSituacao = 'reserva_indisponivel'
        else problemas.push({ nivel: 'aviso', aba: inv.nome, linha: n, coluna: c.reserva, valor: reservaTexto, motivo: 'Valor de "Reserva" não reconhecido — ignorado' })
      }

      const categoria = texto(g('categoria'))
      let categoriaOk: string | null = categoria
      if (categoria && (/^\d+$/.test(categoria.replace(/\D/g, '')) && /\d{2,}/.test(categoria) || /km/i.test(categoria))) {
        problemas.push({ nivel: 'aviso', aba: inv.nome, linha: n, coluna: c.categoria, valor: categoria, motivo: 'Número na coluna Categoria — deixado em branco para revisão' })
        categoriaOk = null
      }
      const combustivel = texto(g('combustivel'))
      let combustivelOk: string | null = combustivel
      if (combustivel && /^\d+$/.test(combustivel)) {
        problemas.push({ nivel: 'aviso', aba: inv.nome, linha: n, coluna: c.combustivel, valor: combustivel, motivo: 'Número na coluna Combustível — deixado em branco para revisão' })
        combustivelOk = null
      }

      const pessoa = (k: 'gerenteGeral' | 'gerenteDireto' | 'responsavel'): string | null => {
        const t = texto(g(k))
        if (!t) return null
        if (PESSOA_IGNORAR.test(chaveTexto(t))) {
          problemas.push({ nivel: 'info', aba: inv.nome, linha: n, coluna: c[k], valor: t, motivo: 'Valor não é um nome de pessoa — deixado em branco' })
          return null
        }
        return t
      }

      const regionalTexto = texto(g('regional'))
      const atendeTodas = !!regionalTexto && chaveTexto(regionalTexto).includes('todos')
      const pac = interpretarPacotes(g('pacotes'))
      const fiscalTexto = texto(g('fiscal'))
      const fiscal = fiscalTexto && !/desmob/.test(chaveTexto(fiscalTexto)) ? fiscalTexto : null

      const veiculo: VeiculoBruto = {
        linha: n,
        placa,
        status,
        reservaPlaca,
        reservaSituacao,
        dataMobilizacao: interpretarData(g('mobilizacao')),
        dataDesmobilizacao: interpretarData(g('desmobilizacao')),
        projeto: texto(g('projeto')),
        locadora: texto(g('locadora')),
        gerencia: texto(g('gerencia')),
        gerenteGeral: pessoa('gerenteGeral'),
        gerenteDireto: pessoa('gerenteDireto'),
        responsavel: pessoa('responsavel'),
        categoria: categoriaOk,
        combustivel: combustivelOk,
        modelo: texto(g('modelo')),
        tipoCartao: texto(g('tipoCartao')),
        kmUltimaPreventiva: inteiro(g('kmPreventiva')),
        regional: atendeTodas ? null : regionalTexto,
        atendeTodasRegionais: atendeTodas,
        pacotes: pac.codigos,
        todosPacotes: pac.todos,
        fiscal,
        contrato: texto(g('contrato')),
        valorCentavos: paraCentavos(g('valor')),
        base: texto(g('base')),
        observacoes: textoLongo(g('observacoes')),
      }
      if (veiculo.dataDesmobilizacao && veiculo.dataMobilizacao && veiculo.dataDesmobilizacao < veiculo.dataMobilizacao) {
        problemas.push({ nivel: 'aviso', aba: inv.nome, linha: n, coluna: c.desmobilizacao, valor: veiculo.dataDesmobilizacao, motivo: 'Desmobilização antes da mobilização — data de desmobilização descartada' })
        veiculo.dataDesmobilizacao = null
      }
      if (veiculo.status === 'desmobilizado' && !veiculo.dataDesmobilizacao) {
        problemas.push({ nivel: 'info', aba: inv.nome, linha: n, coluna: c.desmobilizacao, valor: null, motivo: 'Veículo desmobilizado sem data de desmobilização' })
      }
      contar('projetos', veiculo.projeto)
      contar('locadoras', veiculo.locadora)
      contar('gerencias', veiculo.gerencia)
      contar('pessoas', veiculo.gerenteGeral)
      contar('pessoas', veiculo.gerenteDireto)
      contar('pessoas', veiculo.responsavel)
      contar('categorias', veiculo.categoria)
      contar('combustiveis', veiculo.combustivel)
      contar('modelos', veiculo.modelo)
      contar('tipos-cartao', veiculo.tipoCartao)
      contar('regionais', veiculo.regional)
      contar('bases', veiculo.base)
      veiculos.push(veiculo)
    }
  }

  /* ---------- fiscais */
  const fiscaisSet = new Map<string, string>()
  const abaFiscais = pegar('FISCAIS')
  if (abaFiscais) {
    abasLidas.push(abaFiscais.nome)
    for (const [n, L] of abaFiscais.linhas) {
      for (const v of L.values()) {
        const t = texto(v)
        if (!t || n === 1 || /^fiscais$/i.test(t) || /desmob/i.test(t)) continue
        fiscaisSet.set(chaveTexto(t), t)
      }
    }
  }
  for (const v of veiculos) if (v.fiscal && !fiscaisSet.has(chaveTexto(v.fiscal))) fiscaisSet.set(chaveTexto(v.fiscal), v.fiscal)

  /* ---------- manutenção */
  const man = pegar('02_MANUTENÇÃO')
  const ordens: OSBruta[] = []
  const placasInventario = new Set(veiculos.map((v) => v.placa))
  const foraInventario = new Map<string, { placa: string; locadora: string | null; ordens: number }>()
  if (!man) problemas.push({ nivel: 'erro', aba: '02_MANUTENÇÃO', linha: null, coluna: null, valor: null, motivo: 'Aba não encontrada' })
  else {
    abasLidas.push(man.nome)
    const c = mapearColunas(man.linhas.get(3), COLS_MANUTENCAO, man.nome, problemas)
    const linhasOrdenadas = [...man.linhas.keys()].filter((n) => n >= 4).sort((a, b) => a - b)
    for (const n of linhasOrdenadas) {
      const L = man.linhas.get(n)!
      const g = (k: keyof typeof c) => (c[k] ? L.get(c[k]!) : undefined)
      const placaBruta = texto(g('placa'))
      if (!placaBruta) continue
      const placa = normalizarPlaca(placaBruta)
      if (!placaValida(placa)) {
        problemas.push({ nivel: 'erro', aba: man.nome, linha: n, coluna: c.placa, valor: placaBruta, motivo: 'Placa fora do padrão — OS ignorada' })
        continue
      }
      if (!placasInventario.has(placa)) {
        const fora = foraInventario.get(placa) ?? { placa, locadora: texto(g('locadora')), ordens: 0 }
        fora.ordens += 1
        foraInventario.set(placa, fora)
      }
      const tipoTexto = chaveTexto(texto(g('tipo')) ?? '')
      let tipo: TipoOS = 'corretiva'
      if (tipoTexto.includes('preventiva') && tipoTexto.includes('corretiva')) tipo = 'preventiva_corretiva'
      else if (tipoTexto.includes('preventiva')) tipo = 'preventiva'
      else if (!tipoTexto.includes('corretiva')) {
        problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.tipo, valor: texto(g('tipo')), motivo: 'Tipo vazio — importado como Corretiva' })
      }
      let descricao = textoLongo(g('descricao'))
      if (descricao.length < 5) descricao = descricao ? `${descricao} (descrição curta na planilha)` : '(sem descrição na planilha)'

      let entradaData = interpretarData(g('entrada'))
      let saidaData = interpretarData(g('saida'))
      if (saidaData && !entradaData) {
        entradaData = saidaData
        problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.entrada, valor: null, motivo: 'OS com saída mas sem entrada — usada a data de saída como entrada' })
      }
      if (saidaData && entradaData && saidaData < entradaData) {
        problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.saida, valor: saidaData, motivo: 'Saída antes da entrada — saída ajustada para a data de entrada; revise' })
        saidaData = entradaData
      }
      if (entradaData && saidaData) {
        const dias = (Date.parse(saidaData) - Date.parse(entradaData)) / 86_400_000
        if (dias > 180) {
          problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.saida, valor: `${entradaData} → ${saidaData}`, motivo: `OS com ${Math.round(dias)} dias na oficina — provável erro de digitação do ano` })
        }
      }
      if (saidaData && saidaData > hojeBrasilia()) {
        problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.saida, valor: saidaData, motivo: 'Data de saída no futuro — provável erro de digitação; revise' })
      }
      // A coluna Status (M) é a fonte da verdade: muitas OS foram marcadas "Concluída" sem data de saída.
      const statusTexto = chaveTexto(texto(g('status')) ?? '')
      let status: StatusOS
      let saidaEstimada = false
      if (saidaData) {
        status = 'concluida'
        if (statusTexto.includes('andamento')) {
          problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.status, valor: 'Em Andamento', motivo: 'Status "Em Andamento" mas com data de saída — importada como Concluída' })
        }
      } else if (statusTexto.startsWith('conclu')) {
        status = 'concluida'
        saidaEstimada = true
      } else if (statusTexto.startsWith('agend')) status = 'agendada'
      else if (statusTexto.includes('andamento') || statusTexto === '') status = entradaData ? 'em_andamento' : 'agendada'
      else status = entradaData ? 'em_andamento' : 'agendada'
      if (status === 'concluida' && !saidaData) {
        saidaData = entradaData
        if (!entradaData) status = 'agendada'
        else problemas.push({ nivel: 'info', aba: man.nome, linha: n, coluna: c.saida, valor: null, motivo: 'OS "Concluída" sem data de saída — usada a data de entrada como saída' })
      }
      if (status === 'agendada' && !entradaData) {
        problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.entrada, valor: null, motivo: 'OS sem data de entrada — importada como Agendada' })
      }
      const entradaIso = entradaData
      const pacTexto = texto(g('pacote'))
      const pac = interpretarPacotes(pacTexto)
      const acaoTexto = chaveTexto(texto(g('acao')) ?? '')
      const resPlacaBruta = texto(g('resPlaca'))
      let reserva: ReservaBruta | null = null
      if (resPlacaBruta) {
        const rp = normalizarPlaca(resPlacaBruta)
        if (!placaValida(rp)) {
          problemas.push({ nivel: 'aviso', aba: man.nome, linha: n, coluna: c.resPlaca, valor: resPlacaBruta, motivo: 'Placa do veículo reserva inválida — reserva ignorada' })
        } else {
          const statusTexto = chaveTexto(texto(g('resStatus')) ?? '')
          const dataEntrega = interpretarData(g('resEntrada'))
          const dataDevolucao = interpretarData(g('resDevolucao'))
          let st: StatusReserva = dataDevolucao ? 'encerrada' : dataEntrega ? 'ativa' : 'aguardando'
          if (statusTexto.startsWith('aguard')) st = 'aguardando'
          else if (statusTexto.startsWith('ativ')) st = 'ativa'
          else if (statusTexto.startsWith('encerr')) st = 'encerrada'
          reserva = { placa: rp, modelo: texto(g('resModelo')), dataEntrega, dataDevolucao, status: st }
          if (st === 'ativa' && !dataEntrega) reserva.dataEntrega = entradaIso
          if (st === 'encerrada' && !dataDevolucao) reserva.dataDevolucao = saidaData ?? reserva.dataEntrega ?? entradaIso
          if (st === 'encerrada' && !reserva.dataEntrega) reserva.dataEntrega = entradaIso
        }
      }
      const os: OSBruta = {
        linha: n,
        numeroOriginal: texto(g('os')),
        placa,
        locadora: texto(g('locadora')),
        tipo,
        descricao,
        pacote: pac.todos ? null : (pac.codigos[0] ?? null),
        oficina: texto(g('oficina')),
        dataEntrada: entradaIso,
        kmEntrada: inteiro(g('km')),
        dataSaida: saidaData,
        status,
        custoCentavos: paraCentavos(g('custo')),
        observacoes: [textoLongo(g('observacoes')), saidaEstimada ? '[Importação] Data de saída não informada na planilha; usada a data de entrada.' : '']
          .filter(Boolean)
          .join('\n'),
        responsavelAcao: acaoTexto.includes('vale') ? 'vale' : acaoTexto ? 'locadora' : null,
        reserva,
      }
      contar('oficinas', os.oficina)
      ordens.push(os)
    }
  }

  for (const f of foraInventario.values()) {
    problemas.push({
      nivel: 'aviso',
      aba: '02_MANUTENÇÃO',
      linha: null,
      coluna: 'B',
      valor: f.placa,
      motivo: `Placa com ${f.ordens} OS mas fora do inventário — será criada como "Desmobilizado" para manter o histórico`,
    })
    contar('locadoras', f.locadora)
  }

  /* ---------- telemetria */
  let telemetria: ResultadoTelemetria | null = null
  const km = pegar('KM Atual')
  if (km) {
    abasLidas.push(km.nome)
    telemetria = lerTelemetria(km, 'planilha-rev06')
  }

  const valoresArr = {} as Record<TipoCadastro, ValorEncontrado[]>
  for (const [tipo, mapa] of Object.entries(valores) as [TipoCadastro, Map<string, ValorEncontrado>][]) valoresArr[tipo] = [...mapa.values()]

  verificarConsistencia(veiculos, ordens, problemas)

  return {
    veiculos,
    veiculosForaInventario: [...foraInventario.values()].sort((a, b) => a.placa.localeCompare(b.placa)),
    ordens,
    telemetria,
    fiscais: [...fiscaisSet.values()].sort((a, b) => a.localeCompare(b)),
    valores: valoresArr,
    problemas,
    colunasDescartadas,
    abasLidas,
  }
}

function verificarConsistencia(veiculos: VeiculoBruto[], ordens: OSBruta[], problemas: ProblemaImportacao[]): void {
  const abertas = new Map<string, number>()
  for (const o of ordens) if (o.status === 'em_andamento') abertas.set(o.placa, (abertas.get(o.placa) ?? 0) + 1)
  const inventario = new Set(veiculos.map((v) => v.placa))
  for (const [placa, n] of abertas) {
    if (!inventario.has(placa)) problemas.push({ nivel: 'aviso', aba: '02_MANUTENÇÃO', linha: null, coluna: 'L', valor: placa, motivo: `${n} OS sem data de saída para veículo fora do inventário — revise` })
  }
  for (const v of veiculos) {
    const n = abertas.get(v.placa) ?? 0
    if (v.status === 'em_manutencao' && n === 0) {
      problemas.push({ nivel: 'aviso', aba: '01_INVENTÁRIO', linha: v.linha, coluna: 'A', valor: v.placa, motivo: 'Veículo "Em Manutenção" sem OS aberta na aba de manutenção' })
    }
    if ((v.status === 'ativo' || v.status === 'ativo_coletivo') && n > 0) {
      problemas.push({ nivel: 'aviso', aba: '01_INVENTÁRIO', linha: v.linha, coluna: 'A', valor: v.placa, motivo: `Veículo "Ativo" com ${n} OS aberta(s) — ao importar, passa a "Em manutenção"` })
    }
    if (n > 1) problemas.push({ nivel: 'info', aba: '02_MANUTENÇÃO', linha: null, coluna: 'B', valor: v.placa, motivo: `${n} OS abertas ao mesmo tempo para o mesmo veículo` })
  }
}
