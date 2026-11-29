import type { BaseDados } from '../dados/base'
import { mensagemDeErro } from '../dados/base'
import { gravarJson } from '../armazenamento/adapter'
import { backupNomeado } from '../dados/backup'
import { ARQ_SEQUENCIAS, carimbo, PASTA_IMPORTACOES } from '../dados/caminhos'
import {
  TIPOS_CADASTRO,
  type Alias,
  type ItemCadastro,
  type OrdemServico,
  type Reserva,
  type TipoCadastro,
  type Usuario,
  type Veiculo,
} from '../esquemas'
import { dataComHoraBrasilia } from '../regras/datas'
import { chaveTexto, slug } from '../regras/texto'
import { veiculoVazio } from '../servicos/operacoes'
import { aplicarNormalizacao, sugerirNormalizacao, type MapaNormalizacao } from './normalizacao'
import type { AnalisePlanilha, ProblemaImportacao } from './planilha-rev06'

/** Cadastros que passam pela normalização assistida. */
export const CADASTROS_NORMALIZADOS: TipoCadastro[] = [
  'locadoras',
  'oficinas',
  'gerencias',
  'pessoas',
  'bases',
  'regionais',
  'projetos',
  'categorias',
  'combustiveis',
  'modelos',
  'tipos-cartao',
]

export function sugerirMapas(base: BaseDados, analise: AnalisePlanilha): Record<TipoCadastro, MapaNormalizacao> {
  const mapas = {} as Record<TipoCadastro, MapaNormalizacao>
  for (const tipo of CADASTROS_NORMALIZADOS) {
    mapas[tipo] = sugerirNormalizacao(tipo, analise.valores[tipo] ?? [], base.cadastros[tipo].itens, base.aliases)
  }
  return mapas
}

export interface PlanoImportacao {
  cadastrosNovos: Record<TipoCadastro, ItemCadastro[]>
  usuariosNovos: Usuario[]
  aliases: Alias[]
  veiculos: { dados: Veiculo; origem: string }[]
  ordens: { dados: OrdemServico; origem: string }[]
  reservas: { dados: Reserva; origem: string }[]
  problemas: ProblemaImportacao[]
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Monta tudo o que será gravado, sem gravar nada (simulação). */
export function montarPlano(base: BaseDados, analise: AnalisePlanilha, mapas: Record<TipoCadastro, MapaNormalizacao>): PlanoImportacao {
  const problemas = [...analise.problemas]
  const cadastrosNovos = {} as Record<TipoCadastro, ItemCadastro[]>
  const resolvedores = {} as Record<TipoCadastro, Map<string, string | null>>
  const aliases: Alias[] = []
  for (const tipo of TIPOS_CADASTRO) {
    cadastrosNovos[tipo] = []
    const mapa = mapas[tipo]
    if (!mapa) {
      resolvedores[tipo] = new Map()
      continue
    }
    const extras = (nome: string): Partial<ItemCadastro> =>
      tipo === 'modelos' ? { intervalo_preventiva_km: chaveTexto(nome).includes('renegade') ? 12000 : 10000 } : {}
    const r = aplicarNormalizacao(mapa, base.cadastros[tipo].itens, extras)
    cadastrosNovos[tipo] = r.novosItens
    resolvedores[tipo] = r.resolver
    aliases.push(...r.aliases)
  }
  const id = (tipo: TipoCadastro, valor: string | null): string | null => (valor ? (resolvedores[tipo].get(chaveTexto(valor)) ?? null) : null)

  // pacotes por código
  const pacotes = [...base.cadastros.pacotes.itens]
  const idPacote = (codigo: string): string => {
    const existente = pacotes.find((p) => p.codigo === codigo || chaveTexto(p.nome) === chaveTexto(codigo))
    if (existente) return existente.id
    const novo: ItemCadastro = { id: `pacote-${slug(codigo)}`, nome: codigo === 'super' ? 'Superestrutura' : `Pacote ${codigo}`, codigo, ativo: true }
    pacotes.push(novo)
    cadastrosNovos.pacotes.push(novo)
    return novo.id
  }
  const todosPacotes = () => [...'12345678'].map((c) => idPacote(c))

  // fiscais → usuários
  const usuariosNovos: Usuario[] = []
  const idFiscal = new Map<string, string>()
  for (const u of base.usuarios) idFiscal.set(chaveTexto(u.nome), u.id)
  for (const nome of analise.fiscais) {
    const chave = chaveTexto(nome)
    if (idFiscal.has(chave)) continue
    // aceita "Ana" casando com "Ana Silva"
    const parcial = [...idFiscal.entries()].find(([k]) => k.startsWith(chave + ' ') || chave.startsWith(k + ' '))
    if (parcial) {
      idFiscal.set(chave, parcial[1])
      continue
    }
    let novoId = `u-${slug(nome)}`.slice(0, 60)
    let n = 2
    while (base.usuarios.some((u) => u.id === novoId) || usuariosNovos.some((u) => u.id === novoId)) novoId = `u-${slug(nome)}-${n++}`.slice(0, 64)
    usuariosNovos.push({ id: novoId, nome, perfil: 'fiscal', gerencia_ids: [], ativo: true })
    idFiscal.set(chave, novoId)
  }
  const fiscalPorNome = (nome: string | null): string | null => {
    if (!nome) return null
    const chave = chaveTexto(nome)
    return idFiscal.get(chave) ?? [...idFiscal.entries()].find(([k]) => k.startsWith(chave + ' ') || chave.startsWith(k + ' '))?.[1] ?? null
  }

  // veículos
  const veiculos: PlanoImportacao['veiculos'] = []
  const porPlaca = new Map<string, Veiculo>()
  for (const v of analise.veiculos) {
    const dados: Veiculo = {
      ...veiculoVazio(v.placa),
      status: v.status,
      projeto_id: id('projetos', v.projeto),
      locadora_id: id('locadoras', v.locadora),
      gerencia_id: id('gerencias', v.gerencia),
      gerente_geral_id: id('pessoas', v.gerenteGeral),
      gerente_direto_id: id('pessoas', v.gerenteDireto),
      responsavel_direto_id: id('pessoas', v.responsavel),
      fiscal_usuario_id: fiscalPorNome(v.fiscal),
      categoria_id: id('categorias', v.categoria),
      combustivel_id: id('combustiveis', v.combustivel),
      modelo_id: id('modelos', v.modelo),
      tipo_cartao_id: id('tipos-cartao', v.tipoCartao),
      regional_id: id('regionais', v.regional),
      atende_todas_regionais: v.atendeTodasRegionais,
      pacote_ids: v.todosPacotes ? todosPacotes() : v.pacotes.map(idPacote),
      base_id: id('bases', v.base),
      data_mobilizacao: v.dataMobilizacao,
      data_desmobilizacao: v.dataDesmobilizacao,
      km_ultima_preventiva: v.kmUltimaPreventiva,
      contrato_locadora_numero: v.contrato,
      valor_mensal_centavos: v.valorCentavos,
      reserva_situacao: v.reservaSituacao,
      observacoes: v.observacoes,
    }
    porPlaca.set(v.placa, dados)
    veiculos.push({ dados, origem: `aba 01_INVENTÁRIO, linha ${v.linha}` })
  }
  for (const f of analise.veiculosForaInventario) {
    const dados: Veiculo = { ...veiculoVazio(f.placa), status: 'desmobilizado', locadora_id: id('locadoras', f.locadora), observacoes: 'Criado na importação: placa só existia na aba de manutenção.' }
    porPlaca.set(f.placa, dados)
    veiculos.push({ dados, origem: 'aba 02_MANUTENÇÃO (placa fora do inventário)' })
  }

  // ordens — a chave de origem (placa + entrada + início da descrição) torna a reimportação idempotente
  const chaveOS = (o: { placa: string; dataEntrada: string | null; descricao: string }) => `rev06|${o.placa}|${o.dataEntrada ?? '-'}|${chaveTexto(o.descricao).slice(0, 60)}`
  const existentePorOrigem = new Map<string, string>()
  for (const [numero, r] of base.ordens) if (r.dados.origem_importacao) existentePorOrigem.set(r.dados.origem_importacao, numero)
  const reservaPorOrigem = new Map<string, string>()
  for (const [numero, r] of base.reservas) if (r.dados.origem_importacao) reservaPorOrigem.set(r.dados.origem_importacao, numero)
  const vistasNoArquivo = new Map<string, number>()
  const ordens: PlanoImportacao['ordens'] = []
  const usados = new Set<string>(base.ordens.keys())
  const numerosOriginais = new Map<string, number>()
  for (const o of analise.ordens) {
    const m = /^MAN-?(\d{1,6})$/i.exec(o.numeroOriginal ?? '')
    if (m) numerosOriginais.set(`MAN-${m[1]!.padStart(6, '0')}`, (numerosOriginais.get(`MAN-${m[1]!.padStart(6, '0')}`) ?? 0) + 1)
  }
  let maior = Math.max(0, ...[...usados, ...numerosOriginais.keys()].map((n) => Number(/(\d{6})/.exec(n)?.[1] ?? 0)))
  const reservas: PlanoImportacao['reservas'] = []
  let numReserva = Math.max(0, ...[...base.reservas.keys()].map((n) => Number(/(\d{6})/.exec(n)?.[1] ?? 0)))
  const osAbertaPorPlaca = new Map<string, string>()

  for (const o of analise.ordens) {
    let numero: string
    const base0 = chaveOS(o)
    const repeticao = (vistasNoArquivo.get(base0) ?? 0) + 1
    vistasNoArquivo.set(base0, repeticao)
    const origemOS = repeticao > 1 ? `${base0}|${repeticao}` : base0
    const m = /^MAN-?(\d{1,6})$/i.exec(o.numeroOriginal ?? '')
    const candidato = m ? `MAN-${m[1]!.padStart(6, '0')}` : null
    const jaImportada = existentePorOrigem.get(origemOS)
    if (jaImportada) numero = jaImportada
    else if (candidato && numerosOriginais.get(candidato) === 1 && !usados.has(candidato)) numero = candidato
    else {
      maior += 1
      numero = `MAN-${String(maior).padStart(6, '0')}`
      if (candidato) problemas.push({ nivel: 'info', aba: '02_MANUTENÇÃO', linha: o.linha, coluna: 'A', valor: o.numeroOriginal, motivo: `Número repetido — importado como ${numero}` })
    }
    usados.add(numero)
    const veiculo = porPlaca.get(o.placa)
    const entrada = o.dataEntrada ? dataComHoraBrasilia(o.dataEntrada, 8) : null
    let saida = o.dataSaida ? dataComHoraBrasilia(o.dataSaida, 17) : null
    if (saida && entrada && saida < entrada) saida = entrada
    const dados: OrdemServico = {
      numero,
      veiculo_placa: o.placa,
      tipo: o.tipo,
      descricao: o.descricao,
      pacote_id: o.pacote ? idPacote(o.pacote) : null,
      oficina_id: id('oficinas', o.oficina),
      status: o.status,
      data_agendada: null,
      data_entrada: entrada,
      km_entrada: o.kmEntrada,
      data_saida: saida,
      responsavel_acao: o.responsavelAcao,
      custo_reembolsavel_centavos: o.custoCentavos,
      observacoes: o.observacoes,
      fiscal_usuario_id: veiculo?.fiscal_usuario_id ?? null,
      locadora_id: veiculo?.locadora_id ?? id('locadoras', o.locadora),
      status_veiculo_anterior: null,
      anexos: [],
      origem_importacao: origemOS,
    }
    if (o.locadora && veiculo?.locadora_id && id('locadoras', o.locadora) !== veiculo.locadora_id) {
      problemas.push({ nivel: 'info', aba: '02_MANUTENÇÃO', linha: o.linha, coluna: 'C', valor: o.locadora, motivo: 'Locadora da OS diferente da do veículo — usada a do veículo' })
    }
    if (dados.status === 'em_andamento' && veiculo) {
      dados.status_veiculo_anterior = veiculo.status === 'em_manutencao' ? 'ativo' : veiculo.status
      if (veiculo.status !== 'desmobilizado') veiculo.status = 'em_manutencao'
      if (!osAbertaPorPlaca.has(o.placa)) osAbertaPorPlaca.set(o.placa, numero)
    }
    ordens.push({ dados, origem: `aba 02_MANUTENÇÃO, linha ${o.linha}` })

    if (o.reserva) {
      const r = o.reserva
      const origemRes = `${origemOS}|reserva`
      const numeroRes = reservaPorOrigem.get(origemRes) ?? `RES-${String(++numReserva).padStart(6, '0')}`
      const daFrota = r.placa && porPlaca.has(r.placa) && r.placa !== o.placa
      const res: Reserva = {
        numero: numeroRes,
        origem_importacao: origemRes,
        os_numero: numero,
        veiculo_reserva_placa: daFrota ? r.placa : null,
        placa_externa: daFrota ? null : r.placa,
        modelo: r.modelo ?? '',
        status: r.status,
        data_entrega: r.dataEntrega ? dataComHoraBrasilia(r.dataEntrega, 8) : null,
        data_devolucao: r.dataDevolucao ? dataComHoraBrasilia(r.dataDevolucao, 17) : null,
        pacote_id: dados.pacote_id,
      }
      if (res.status === 'aguardando') {
        res.data_entrega = null
        res.data_devolucao = null
      }
      if (res.data_devolucao && res.data_entrega && res.data_devolucao < res.data_entrega) res.data_devolucao = res.data_entrega
      reservas.push({ dados: res, origem: `aba 02_MANUTENÇÃO, linha ${o.linha}` })
    }
  }

  // reservas indicadas no inventário (coluna Reserva com placa)
  for (const v of analise.veiculos) {
    if (!v.reservaPlaca) continue
    const os = osAbertaPorPlaca.get(v.placa)
    if (!os) {
      problemas.push({ nivel: 'aviso', aba: '01_INVENTÁRIO', linha: v.linha, coluna: 'D', valor: v.reservaPlaca, motivo: 'Reserva informada mas o veículo não tem OS aberta — reserva não criada' })
      continue
    }
    if (reservas.some((r) => r.dados.os_numero === os && r.dados.status === 'ativa')) continue
    const daFrota = porPlaca.has(v.reservaPlaca)
    const ordem = ordens.find((x) => x.dados.numero === os)
    const origemRes = `rev06|inventario|${v.placa}|${v.reservaPlaca}`
    reservas.push({
      dados: {
        numero: reservaPorOrigem.get(origemRes) ?? `RES-${String(++numReserva).padStart(6, '0')}`,
        origem_importacao: origemRes,
        os_numero: os,
        veiculo_reserva_placa: daFrota ? v.reservaPlaca : null,
        placa_externa: daFrota ? null : v.reservaPlaca,
        modelo: '',
        status: 'ativa',
        data_entrega: ordem?.dados.data_entrada ?? null,
        data_devolucao: null,
        pacote_id: ordem?.dados.pacote_id ?? null,
      },
      origem: `aba 01_INVENTÁRIO, linha ${v.linha}`,
    })
  }
  // um veículo só pode estar em uma reserva ativa
  const ativas = new Map<string, string>()
  for (const r of reservas) {
    const placa = r.dados.veiculo_reserva_placa
    if (r.dados.status !== 'ativa' || !placa) continue
    if (ativas.has(placa)) {
      r.dados.status = 'encerrada'
      r.dados.data_devolucao = r.dados.data_entrega
      problemas.push({ nivel: 'aviso', aba: '02_MANUTENÇÃO', linha: null, coluna: 'Q', valor: placa, motivo: `Veículo em duas reservas ativas — ${r.dados.numero} importada como encerrada` })
    } else ativas.set(placa, r.dados.numero)
  }

  return { cadastrosNovos, usuariosNovos, aliases, veiculos, ordens, reservas, problemas }
}

export interface ResultadoImportacao {
  pasta: string
  criados: { veiculos: number; ordens: number; reservas: number; telemetria: number; cadastros: number; usuarios: number }
  ignorados: number
  erros: { origem: string; motivo: string }[]
  backup: string | null
}

/** Grava o plano. Itens que já existem são pulados (permite retomar uma importação interrompida). */
export async function executarImportacao(
  base: BaseDados,
  plano: PlanoImportacao,
  analise: AnalisePlanilha,
  origem: { nomeArquivo: string; sha256: string },
  progresso?: (feito: number, total: number, etapa: string) => void,
): Promise<ResultadoImportacao> {
  const agora = base.agora()
  const pasta = `${PASTA_IMPORTACOES}/${carimbo(agora.toISOString())}__planilha-rev06`
  const vazia = base.veiculos.size === 0 && base.ordens.size === 0
  const backup = vazia ? null : await backupNomeado(base.adapter, 'antes-da-importacao', agora)
  const criados = { veiculos: 0, ordens: 0, reservas: 0, telemetria: 0, cadastros: 0, usuarios: 0 }
  const erros: ResultadoImportacao['erros'] = []
  let ignorados = 0

  await gravarJson(base.adapter, `${pasta}/origem.json`, {
    arquivo: origem.nomeArquivo,
    sha256: origem.sha256,
    importado_em: agora.toISOString(),
    importado_por: base.obterAutor(),
    colunas_descartadas: analise.colunasDescartadas,
    situacao: 'em_andamento',
  })

  progresso?.(0, 1, 'Gravando cadastros')
  for (const tipo of TIPOS_CADASTRO) {
    const novos = plano.cadastrosNovos[tipo]
    if (!novos || novos.length === 0) continue
    const atuais = base.cadastros[tipo]
    const ids = new Set(atuais.itens.map((i) => i.id))
    const somar = novos.filter((n) => !ids.has(n.id))
    if (somar.length === 0) continue
    await base.salvarCadastro(tipo, [...atuais.itens, ...somar], `Importação da planilha (${somar.length} novos)`, atuais.versao)
    criados.cadastros += somar.length
  }
  const novosUsuarios = plano.usuariosNovos.filter((u) => !base.usuarios.some((x) => x.id === u.id))
  if (novosUsuarios.length > 0) {
    await base.salvarUsuarios([...base.usuarios, ...novosUsuarios], 'Fiscais criados pela importação')
    criados.usuarios = novosUsuarios.length
  }
  const aliasesNovos = plano.aliases.filter((a) => !base.aliases.some((b) => b.cadastro === a.cadastro && chaveTexto(b.valor_original) === chaveTexto(a.valor_original)))
  if (aliasesNovos.length > 0) await base.salvarAliases([...base.aliases, ...aliasesNovos])

  const total = plano.veiculos.length + plano.ordens.length + plano.reservas.length
  let feito = 0
  const passo = (etapa: string) => {
    feito += 1
    if (feito % 20 === 0 || feito === total) progresso?.(feito, total, etapa)
  }
  for (const v of plano.veiculos) {
    passo('Gravando veículos')
    if (base.veiculos.has(v.dados.placa)) {
      ignorados += 1
      continue
    }
    try {
      await base.registrar('inventario', v.dados.placa, 'importado', v.dados, { esperadoEventoId: null, motivo: `Importado da planilha Rev 06, ${v.origem}`, emLote: true })
      criados.veiculos += 1
    } catch (erro) {
      erros.push({ origem: v.origem, motivo: mensagemDeErro(erro) })
    }
  }
  for (const o of plano.ordens) {
    passo('Gravando ordens de serviço')
    if (base.ordens.has(o.dados.numero)) {
      ignorados += 1
      continue
    }
    try {
      await base.registrar('manutencao', o.dados.numero, 'importada', o.dados, { esperadoEventoId: null, motivo: `Importado da planilha Rev 06, ${o.origem}`, emLote: true })
      criados.ordens += 1
    } catch (erro) {
      erros.push({ origem: o.origem, motivo: mensagemDeErro(erro) })
    }
  }
  for (const r of plano.reservas) {
    passo('Gravando reservas')
    if (base.reservas.has(r.dados.numero)) {
      ignorados += 1
      continue
    }
    try {
      await base.registrar('reservas', r.dados.numero, 'importada', r.dados, { esperadoEventoId: null, motivo: `Importado da planilha Rev 06, ${r.origem}`, emLote: true })
      criados.reservas += 1
    } catch (erro) {
      erros.push({ origem: r.origem, motivo: mensagemDeErro(erro) })
    }
  }
  if (analise.telemetria && analise.telemetria.linhas.length > 0) {
    progresso?.(total, total, 'Gravando telemetria')
    const r = await base.salvarTelemetria(analise.telemetria.linhas, `planilha-${origem.sha256.slice(0, 8)}`)
    criados.telemetria = r.novas + r.atualizadas
  }
  await gravarJson(base.adapter, ARQ_SEQUENCIAS, {
    MAN: Math.max(0, ...[...base.ordens.keys()].map((n) => Number(/(\d{6})/.exec(n)?.[1] ?? 0))),
    RES: Math.max(0, ...[...base.reservas.keys()].map((n) => Number(/(\d{6})/.exec(n)?.[1] ?? 0))),
  })
  progresso?.(total, total, 'Atualizando índices')
  await base.publicarCargaEmLote(`Importação da planilha ${origem.nomeArquivo}`)

  const relatorio = {
    arquivo: origem.nomeArquivo,
    sha256: origem.sha256,
    concluido_em: base.agora().toISOString(),
    criados,
    ignorados,
    erros,
    colunas_descartadas: analise.colunasDescartadas,
    problemas: plano.problemas,
  }
  await gravarJson(base.adapter, `${pasta}/relatorio.json`, relatorio)
  await gravarJson(base.adapter, `${pasta}/origem.json`, {
    arquivo: origem.nomeArquivo,
    sha256: origem.sha256,
    importado_em: agora.toISOString(),
    importado_por: base.obterAutor(),
    colunas_descartadas: analise.colunasDescartadas,
    situacao: 'concluida',
  })
  return { pasta, criados, ignorados, erros, backup }
}

/** Verifica se este arquivo (mesmo SHA-256) já foi importado. */
export async function importacaoAnterior(base: BaseDados, hash: string): Promise<string | null> {
  for (const e of await base.adapter.listar(PASTA_IMPORTACOES)) {
    if (e.tipo !== 'pasta') continue
    const texto = await base.adapter.lerTexto(`${PASTA_IMPORTACOES}/${e.nome}/origem.json`).catch(() => null)
    if (!texto) continue
    try {
      const o = JSON.parse(texto) as { sha256?: string; situacao?: string; importado_em?: string }
      if (o.sha256 === hash && o.situacao === 'concluida') return o.importado_em ?? e.nome
    } catch {
      continue
    }
  }
  return null
}
