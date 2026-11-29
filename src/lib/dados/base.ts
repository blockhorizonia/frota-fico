import { gravarJson, lerJson, type StorageAdapter } from '../armazenamento/adapter'
import {
  CONFIGURACOES_PADRAO,
  TIPOS_CADASTRO,
  VERSAO_SCHEMA,
  zAlias,
  zArquivoCadastro,
  zArquivoTelemetria,
  zArquivoUsuarios,
  zAtual,
  zConfiguracoes,
  zEvento,
  zManifesto,
  zOrdemServico,
  zPonteiroDiario,
  zReserva,
  zTrava,
  zVeiculo,
  type Alias,
  type ArquivoCadastro,
  type Atual,
  type Autor,
  type Configuracoes,
  type Entidade,
  type Evento,
  type ItemCadastro,
  type LinhaTelemetria,
  type Manifesto,
  type OrdemServico,
  type Reserva,
  type TipoCadastro,
  type Trava,
  type Usuario,
  type Veiculo,
} from '../esquemas'
import {
  ARQ_ALIASES,
  ARQ_CONFIG,
  ARQ_MANIFESTO,
  ARQ_MARCA,
  ARQ_SEQUENCIAS,
  ARQ_USUARIOS,
  PASTA_DIARIO,
  PASTA_LOCKS,
  PASTA_TELEMETRIA,
  PASTAS_RAIZ,
  arqAtual,
  arqCadastro,
  arqEvento,
  arqIndice,
  arqPonteiroDiario,
  arqTelemetria,
  arqTrava,
  carimbo,
  diaDoIso,
  pareceCopiaDeConflito,
  pastaHistorico,
  pastaHistoricoCadastro,
  validarIdRegistro,
} from './caminhos'
import { aplicarEventos, criarEvento, diferenca, type Dados } from './eventos'
import { CADASTROS_INICIAIS } from './cadastros-iniciais'

/* ------------------------------------------------------------------ tipos */

export interface Registro<T> {
  meta: Omit<Atual, 'dados'>
  dados: T
}

export interface ProblemaIntegridade {
  tipo: 'arquivo_invalido' | 'copia_conflito' | 'divergencia' | 'trava_vencida' | 'numero_duplicado' | 'sem_atual'
  caminho: string
  detalhe: string
}

export class ErroConflito extends Error {
  constructor(
    public readonly entidade: Entidade,
    public readonly registroId: string,
    public readonly dadosNoDisco: Dados,
    public readonly autorNoDisco: Autor,
    public readonly emNoDisco: string,
    public readonly eventoNoDisco: string,
  ) {
    super(`${autorNoDisco.nome} alterou este item enquanto você editava. Revise as diferenças antes de salvar.`)
    this.name = 'ErroConflito'
  }
}

export class ErroValidacao extends Error {
  constructor(
    mensagem: string,
    public readonly campos: Record<string, string>,
  ) {
    super(mensagem)
    this.name = 'ErroValidacao'
  }
}

type TiposEntidade = { inventario: Veiculo; manutencao: OrdemServico; reservas: Reserva }

const ESQUEMAS = { inventario: zVeiculo, manutencao: zOrdemServico, reservas: zReserva } as const

export type Progresso = (feito: number, total: number, etapa: string) => void

interface ArquivoIndice {
  gerado_em: string
  registros: Atual[]
}

const DIAS_RELEITURA_DIARIO = 2
const MAX_BYTES_JSON = 5 * 1024 * 1024
export const AUTOR_SISTEMA: Autor = { id: 'sistema', nome: 'Sistema' }

/* ------------------------------------------------------------------ classe */

/**
 * Fonte única de verdade em memória, espelho da pasta de dados.
 * Toda alteração grava: evento no histórico → ponteiro no diário → atual.json.
 */
export class BaseDados {
  manifesto: Manifesto | null = null
  config: Configuracoes = { ...CONFIGURACOES_PADRAO }
  configVersao = 0
  usuarios: Usuario[] = []
  usuariosVersao = 0
  cadastros = {} as Record<TipoCadastro, ArquivoCadastro>
  aliases: Alias[] = []
  veiculos = new Map<string, Registro<Veiculo>>()
  ordens = new Map<string, Registro<OrdemServico>>()
  reservas = new Map<string, Registro<Reserva>>()
  telemetria = new Map<string, LinhaTelemetria[]>()
  problemas: ProblemaIntegridade[] = []
  somenteLeitura = false
  versaoMemoria = 0

  private autor: Autor = AUTOR_SISTEMA
  private ouvintes = new Set<() => void>()
  private eventosVistos = new Set<string>()
  private timerIndices: ReturnType<typeof setTimeout> | null = null

  constructor(
    public readonly adapter: StorageAdapter,
    private readonly relogio: () => Date = () => new Date(),
  ) {
    for (const tipo of TIPOS_CADASTRO) this.cadastros[tipo] = { tipo, versao: 0, atualizado_em: null, itens: [] }
  }

  /* -------------------------------------------------------------- utilidades */

  agora(): Date {
    return this.relogio()
  }

  definirAutor(autor: Autor): void {
    this.autor = autor
  }

  obterAutor(): Autor {
    return this.autor
  }

  aoMudar(ouvinte: () => void): () => void {
    this.ouvintes.add(ouvinte)
    return () => this.ouvintes.delete(ouvinte)
  }

  private notificar(): void {
    this.versaoMemoria += 1
    for (const ouvinte of this.ouvintes) ouvinte()
  }

  private garantirEscrita(): void {
    if (this.somenteLeitura) throw new Error('A pasta está em modo consulta (somente leitura). Nada foi gravado.')
  }

  private async lerJsonSeguro<T>(caminho: string, validar: (dado: unknown) => T): Promise<T | null> {
    try {
      const texto = await this.adapter.lerTexto(caminho)
      if (texto === null) return null
      if (texto.length > MAX_BYTES_JSON) throw new Error('arquivo maior que 5 MB')
      return validar(JSON.parse(texto))
    } catch (erro) {
      this.registrarProblema({ tipo: 'arquivo_invalido', caminho, detalhe: mensagemDeErro(erro) })
      return null
    }
  }

  private registrarProblema(problema: ProblemaIntegridade): void {
    if (!this.problemas.some((p) => p.caminho === problema.caminho && p.tipo === problema.tipo)) this.problemas.push(problema)
  }

  mapa<E extends Entidade>(entidade: E): Map<string, Registro<TiposEntidade[E]>> {
    const mapas = { inventario: this.veiculos, manutencao: this.ordens, reservas: this.reservas }
    return mapas[entidade] as unknown as Map<string, Registro<TiposEntidade[E]>>
  }

  /* -------------------------------------------------------------- criação e carga */

  static async criarNova(adapter: StorageAdapter, nome: string, relogio?: () => Date): Promise<BaseDados> {
    const base = new BaseDados(adapter, relogio)
    const agora = base.agora().toISOString()
    for (const pasta of PASTAS_RAIZ) await adapter.gravarTexto(`${pasta}/.keep`, '')
    const manifesto: Manifesto = { id_base: crypto.randomUUID(), versao_schema: VERSAO_SCHEMA, criada_em: agora, nome }
    await gravarJson(adapter, ARQ_MANIFESTO, manifesto)
    await gravarJson(adapter, ARQ_CONFIG, { versao: 0, atualizado_em: agora, valores: CONFIGURACOES_PADRAO })
    await gravarJson(adapter, ARQ_USUARIOS, { versao: 0, atualizado_em: null, itens: [] })
    for (const tipo of TIPOS_CADASTRO) {
      await gravarJson(adapter, arqCadastro(tipo), { tipo, versao: 0, atualizado_em: null, itens: CADASTROS_INICIAIS[tipo] ?? [] })
    }
    await gravarJson(adapter, ARQ_ALIASES, [])
    await gravarJson(adapter, ARQ_SEQUENCIAS, { MAN: 0, RES: 0 })
    await base.carregar()
    return base
  }

  static async eBaseValida(adapter: StorageAdapter): Promise<boolean> {
    return adapter.existe(ARQ_MANIFESTO)
  }

  async carregar(progresso?: Progresso): Promise<void> {
    this.problemas = []
    const manifesto = await this.lerJsonSeguro(ARQ_MANIFESTO, (d) => zManifesto.parse(d))
    if (!manifesto) throw new Error('Esta pasta não é uma base do sistema (manifesto.json ausente ou inválido).')
    this.manifesto = manifesto
    this.somenteLeitura = manifesto.versao_schema > VERSAO_SCHEMA || !(await this.adapter.podeGravar())

    progresso?.(0, 5, 'Lendo configurações')
    await this.carregarConfigUsuariosCadastros()

    progresso?.(1, 5, 'Lendo índices')
    const usouIndices = await this.carregarDeIndices()
    if (!usouIndices) await this.carregarCompleto(progresso)

    progresso?.(3, 5, 'Verificando alterações recentes')
    const alterados = await this.aplicarDiario(true)
    if (!usouIndices || alterados > 0) await this.salvarIndices()

    progresso?.(4, 5, 'Lendo telemetria')
    await this.carregarTelemetria()
    await this.verificarIntegridadeRapida()
    progresso?.(5, 5, 'Pronto')
    this.notificar()
  }

  private async carregarConfigUsuariosCadastros(): Promise<void> {
    const cfg = await this.lerJsonSeguro(ARQ_CONFIG, (d) => {
      const bruto = d as { versao?: number; valores?: unknown }
      return { versao: Number(bruto.versao ?? 0), valores: zConfiguracoes.parse(bruto.valores) }
    })
    if (cfg) {
      this.config = cfg.valores
      this.configVersao = cfg.versao
    }
    const usuarios = await this.lerJsonSeguro(ARQ_USUARIOS, (d) => zArquivoUsuarios.parse(d))
    if (usuarios) {
      this.usuarios = usuarios.itens
      this.usuariosVersao = usuarios.versao
    }
    for (const tipo of TIPOS_CADASTRO) {
      const arquivo = await this.lerJsonSeguro(arqCadastro(tipo), (d) => zArquivoCadastro.parse(d))
      if (arquivo) this.cadastros[tipo] = arquivo
    }
    this.aliases = (await this.lerJsonSeguro(ARQ_ALIASES, (d) => zAlias.array().parse(d))) ?? []
  }

  private async carregarDeIndices(): Promise<boolean> {
    const marca = await lerJson<{ ate: string }>(this.adapter, ARQ_MARCA).catch(() => null)
    if (!marca) return false
    for (const entidade of ['inventario', 'manutencao', 'reservas'] as const) {
      const indice = await this.lerJsonSeguro<ArquivoIndice>(arqIndice(entidade), (d) => d as ArquivoIndice)
      if (!indice || !Array.isArray(indice.registros)) return false
      const mapa = this.mapa(entidade)
      mapa.clear()
      for (const bruto of indice.registros) {
        const registro = this.validarAtual(entidade, bruto, arqIndice(entidade))
        if (registro) mapa.set(registro.meta.registro_id, registro as never)
      }
    }
    return true
  }

  private async carregarCompleto(progresso?: Progresso): Promise<void> {
    for (const entidade of ['inventario', 'manutencao', 'reservas'] as const) {
      const mapa = this.mapa(entidade)
      mapa.clear()
      const pastas = (await this.adapter.listar(entidade)).filter((e) => e.tipo === 'pasta')
      let feito = 0
      for (const pasta of pastas) {
        feito += 1
        if (feito % 25 === 0) progresso?.(feito, pastas.length, `Lendo ${entidade}`)
        await this.recarregarRegistro(entidade, pasta.nome)
      }
    }
  }

  private validarAtual<E extends Entidade>(entidade: E, bruto: unknown, caminho: string): Registro<TiposEntidade[E]> | null {
    const atual = zAtual.safeParse(bruto)
    if (!atual.success) {
      this.registrarProblema({ tipo: 'arquivo_invalido', caminho, detalhe: atual.error.issues[0]?.message ?? 'formato inválido' })
      return null
    }
    const dados = ESQUEMAS[entidade].safeParse(atual.data.dados)
    if (!dados.success) {
      const issue = dados.error.issues[0]
      this.registrarProblema({
        tipo: 'arquivo_invalido',
        caminho,
        detalhe: `${atual.data.registro_id}: ${issue?.path.join('.') ?? ''} ${issue?.message ?? 'dados inválidos'}`,
      })
      return null
    }
    const { dados: _ignorado, ...meta } = atual.data
    void _ignorado
    return { meta, dados: dados.data as TiposEntidade[E] }
  }

  /** Relê um item do disco. Se o atual.json estiver ausente mas houver histórico, reconstrói. */
  async recarregarRegistro(entidade: Entidade, id: string): Promise<void> {
    try {
      validarIdRegistro(entidade, id)
    } catch {
      this.registrarProblema({ tipo: 'arquivo_invalido', caminho: `${entidade}/${id}`, detalhe: 'Nome de pasta fora do padrão' })
      return
    }
    const caminho = arqAtual(entidade, id)
    const bruto = await this.lerJsonSeguro(caminho, (d) => d)
    if (bruto === null) {
      const eventos = await this.lerHistorico(entidade, id)
      if (eventos.length === 0) return
      this.registrarProblema({ tipo: 'sem_atual', caminho, detalhe: 'atual.json ausente — reconstruído a partir do histórico' })
      await this.reconstruirRegistro(entidade, id, eventos)
      return
    }
    const registro = this.validarAtual(entidade, bruto, caminho)
    if (registro) this.mapa(entidade).set(id, registro as never)
  }

  private async carregarTelemetria(): Promise<void> {
    this.telemetria.clear()
    for (const ano of await this.adapter.listar(PASTA_TELEMETRIA)) {
      if (ano.tipo !== 'pasta' || !/^\d{4}$/.test(ano.nome)) continue
      for (const arq of await this.adapter.listar(`${PASTA_TELEMETRIA}/${ano.nome}`)) {
        const mes = /^(\d{4}-\d{2})\.json$/.exec(arq.nome)?.[1]
        if (!mes) continue
        const dado = await this.lerJsonSeguro(arqTelemetria(mes), (d) => zArquivoTelemetria.parse(d))
        if (dado) this.telemetria.set(mes, dado.linhas)
      }
    }
  }

  /* -------------------------------------------------------------- diário e índices */

  /**
   * Lê os ponteiros do diário dos últimos dias e recarrega os itens alterados
   * por outros usuários. Retorna quantos itens foram recarregados.
   */
  async aplicarDiario(primeiraCarga = false): Promise<number> {
    const hoje = this.agora()
    const dias: string[] = []
    for (let i = 0; i <= DIAS_RELEITURA_DIARIO; i++) {
      dias.push(new Date(hoje.getTime() - i * 86_400_000).toISOString().slice(0, 10))
    }
    const afetados = new Map<string, { entidade: Entidade; id: string }>()
    for (const dia of dias) {
      const arquivos = await this.adapter.listar(`${PASTA_DIARIO}/${dia}`)
      for (const arq of arquivos) {
        if (arq.tipo !== 'arquivo' || !arq.nome.endsWith('.json')) continue
        const chaveVisto = `${dia}/${arq.nome}`
        if (this.eventosVistos.has(chaveVisto)) continue
        this.eventosVistos.add(chaveVisto)
        const ponteiro = await this.lerJsonSeguro(`${PASTA_DIARIO}/${dia}/${arq.nome}`, (d) => zPonteiroDiario.parse(d))
        if (!ponteiro) continue
        if (ponteiro.entidade === 'sistema' && ponteiro.registro_id === 'carga') {
          if (!primeiraCarga) afetados.set('__carga__', { entidade: 'inventario', id: '__carga__' })
          continue
        }
        if (ponteiro.entidade === 'cadastros' || ponteiro.entidade === 'sistema') {
          afetados.set('__cadastros__', { entidade: 'inventario', id: '__cadastros__' })
          continue
        }
        if (ponteiro.entidade === 'telemetria') {
          afetados.set('__telemetria__', { entidade: 'inventario', id: '__telemetria__' })
          continue
        }
        if (!['inventario', 'manutencao', 'reservas'].includes(ponteiro.entidade)) continue
        const entidade = ponteiro.entidade as Entidade
        const registro = this.mapa(entidade).get(ponteiro.registro_id)
        if (!primeiraCarga && registro?.meta.ultimo_evento_id === ponteiro.evento_id) continue
        afetados.set(`${entidade}/${ponteiro.registro_id}`, { entidade, id: ponteiro.registro_id })
      }
    }
    let recarregados = 0
    for (const [chave, alvo] of afetados) {
      if (chave === '__carga__') {
        await this.carregarConfigUsuariosCadastros()
        if (!(await this.carregarDeIndices())) await this.carregarCompleto()
        await this.carregarTelemetria()
      } else if (chave === '__cadastros__') await this.carregarConfigUsuariosCadastros()
      else if (chave === '__telemetria__') await this.carregarTelemetria()
      else {
        const antes = this.mapa(alvo.entidade).get(alvo.id)?.meta.ultimo_evento_id
        await this.recarregarRegistro(alvo.entidade, alvo.id)
        if (this.mapa(alvo.entidade).get(alvo.id)?.meta.ultimo_evento_id === antes) continue
      }
      recarregados += 1
    }
    return recarregados
  }

  /** Chamado periodicamente pela interface (a cada 60 s e ao voltar o foco). */
  async verificarNovidades(): Promise<number> {
    const n = await this.aplicarDiario(false)
    if (n > 0) {
      this.agendarIndices()
      this.notificar()
    }
    return n
  }

  async salvarIndices(): Promise<void> {
    if (this.somenteLeitura) return
    const agora = this.agora().toISOString()
    for (const entidade of ['inventario', 'manutencao', 'reservas'] as const) {
      const registros = [...this.mapa(entidade).values()].map((r) => ({ ...r.meta, dados: r.dados }))
      await gravarJson(this.adapter, arqIndice(entidade), { gerado_em: agora, registros })
    }
    await gravarJson(this.adapter, ARQ_MARCA, { ate: agora })
  }

  agendarIndices(): void {
    if (this.timerIndices) clearTimeout(this.timerIndices)
    this.timerIndices = setTimeout(() => {
      this.timerIndices = null
      this.salvarIndices().catch((erro) => console.error('Falha ao salvar índices', erro))
    }, 5000)
  }

  async finalizarPendentes(): Promise<void> {
    if (this.timerIndices) {
      clearTimeout(this.timerIndices)
      this.timerIndices = null
      await this.salvarIndices()
    }
  }

  /* -------------------------------------------------------------- histórico */

  async lerHistorico(entidade: Entidade, id: string): Promise<Evento[]> {
    const pasta = pastaHistorico(entidade, id)
    const eventos: Evento[] = []
    for (const arq of await this.adapter.listar(pasta)) {
      if (arq.tipo !== 'arquivo') continue
      if (pareceCopiaDeConflito(arq.nome) || !/^[A-Za-z0-9_.-]+\.json$/.test(arq.nome)) {
        this.registrarProblema({ tipo: 'copia_conflito', caminho: `${pasta}/${arq.nome}`, detalhe: 'Arquivo fora do padrão no histórico' })
        continue
      }
      const evento = await this.lerJsonSeguro(`${pasta}/${arq.nome}`, (d) => zEvento.parse(d))
      if (evento) eventos.push(evento)
    }
    return eventos.sort((a, b) => (a.em === b.em ? b.id.localeCompare(a.id) : b.em.localeCompare(a.em)))
  }

  /**
   * Eventos mais recentes de todos os itens (usa os ponteiros do diário).
   * Usado no painel de atividade e na auditoria geral.
   */
  async eventosRecentes(opcoes: { dias?: number; limite?: number; desde?: string; ate?: string } = {}): Promise<Evento[]> {
    const dias = (await this.adapter.listar(PASTA_DIARIO))
      .filter((e) => e.tipo === 'pasta' && /^\d{4}-\d{2}-\d{2}$/.test(e.nome))
      .map((e) => e.nome)
      .filter((d) => (!opcoes.desde || d >= opcoes.desde) && (!opcoes.ate || d <= opcoes.ate))
      .sort()
      .reverse()
      .slice(0, opcoes.dias ?? 3650)
    const limite = opcoes.limite ?? 500
    const eventos: Evento[] = []
    for (const dia of dias) {
      const arquivos = (await this.adapter.listar(`${PASTA_DIARIO}/${dia}`)).filter((a) => a.tipo === 'arquivo' && /^[A-Za-z0-9_.-]+\.json$/.test(a.nome))
      for (const arq of arquivos.map((a) => a.nome).sort().reverse()) {
        if (eventos.length >= limite) return eventos
        const p = await this.lerJsonSeguro(`${PASTA_DIARIO}/${dia}/${arq}`, (d) => zPonteiroDiario.parse(d))
        if (!p) continue
        let caminho: string
        try {
          caminho = ['inventario', 'manutencao', 'reservas'].includes(p.entidade)
            ? arqEvento(p.entidade as Entidade, p.registro_id, p.em, p.evento_id)
            : `${pastaHistoricoCadastro(p.registro_id)}/${carimbo(p.em)}__${p.evento_id.slice(0, 8)}.json`
        } catch {
          continue
        }
        const ev = await this.lerJsonSeguro(caminho, (d) => zEvento.parse(d))
        if (ev) eventos.push(ev)
      }
    }
    return eventos
  }

  /** Estado do item em uma data (somando os eventos até ela). */
  async estadoEmData(entidade: Entidade, id: string, ateIso: string): Promise<Dados | null> {
    const eventos = await this.lerHistorico(entidade, id)
    return aplicarEventos(eventos, ateIso).dados
  }

  /** Refaz o atual.json a partir dos eventos. Retorna true se havia divergência. */
  async reconstruirRegistro(entidade: Entidade, id: string, eventosLidos?: Evento[]): Promise<boolean> {
    const eventos = eventosLidos ?? (await this.lerHistorico(entidade, id))
    const { dados, versao, ultimo } = aplicarEventos(eventos)
    if (!dados || !ultimo) return false
    const atualNovo: Atual = {
      registro_id: id,
      versao,
      ultimo_evento_id: ultimo.id,
      atualizado_em: ultimo.em,
      atualizado_por: ultimo.por,
      dados,
    }
    const caminho = arqAtual(entidade, id)
    const existente = await this.adapter.lerTexto(caminho).catch(() => null)
    const divergente = existente === null || JSON.stringify(JSON.parse(existente).dados) !== JSON.stringify(dados)
    if (divergente && !this.somenteLeitura) await gravarJson(this.adapter, caminho, atualNovo)
    const registro = this.validarAtual(entidade, atualNovo, caminho)
    if (registro) this.mapa(entidade).set(id, registro as never)
    return divergente
  }

  /** Varre todas as pastas e reconstrói cada item a partir do histórico. */
  async reconstruirTudo(progresso?: Progresso): Promise<{ itens: number; divergencias: string[] }> {
    this.garantirEscrita()
    this.problemas = []
    const divergencias: string[] = []
    let itens = 0
    const todas: { entidade: Entidade; id: string }[] = []
    for (const entidade of ['inventario', 'manutencao', 'reservas'] as const) {
      this.mapa(entidade).clear()
      for (const pasta of await this.adapter.listar(entidade)) {
        if (pasta.tipo === 'pasta') todas.push({ entidade, id: pasta.nome })
      }
    }
    for (const { entidade, id } of todas) {
      itens += 1
      if (itens % 20 === 0) progresso?.(itens, todas.length, 'Reconstruindo')
      try {
        validarIdRegistro(entidade, id)
      } catch {
        this.registrarProblema({ tipo: 'arquivo_invalido', caminho: `${entidade}/${id}`, detalhe: 'Nome de pasta fora do padrão' })
        continue
      }
      if (await this.reconstruirRegistro(entidade, id)) divergencias.push(`${entidade}/${id}`)
    }
    await this.corrigirNumerosDuplicados()
    await this.salvarIndices()
    await this.verificarIntegridadeRapida()
    progresso?.(todas.length, todas.length, 'Pronto')
    this.notificar()
    return { itens, divergencias }
  }

  private async corrigirNumerosDuplicados(): Promise<void> {
    // Pastas com sufixo (-B) já existentes são registradas como problema para revisão manual.
    for (const [numero] of this.ordens) {
      if (/-[A-Z]$/.test(numero)) {
        this.registrarProblema({ tipo: 'numero_duplicado', caminho: `manutencao/${numero}`, detalhe: 'Número renomeado por duplicidade' })
      }
    }
  }

  /* -------------------------------------------------------------- gravação */

  /**
   * Grava uma alteração em um item.
   * - esperadoEventoId: id do último evento que a tela carregou (null para criação).
   *   Se o disco tiver outro, lança ErroConflito e nada é gravado.
   */
  async registrar<E extends Entidade>(
    entidade: E,
    id: string,
    acao: string,
    novo: TiposEntidade[E],
    opcoes: { motivo?: string; esperadoEventoId: string | null; forcar?: boolean; emIso?: string; emLote?: boolean },
  ): Promise<Registro<TiposEntidade[E]>> {
    this.garantirEscrita()
    const validacao = ESQUEMAS[entidade].safeParse(novo)
    if (!validacao.success) {
      const campos: Record<string, string> = {}
      for (const issue of validacao.error.issues) campos[issue.path.join('.') || '_'] = issue.message
      throw new ErroValidacao(validacao.error.issues[0]?.message ?? 'Dados inválidos', campos)
    }
    validarIdRegistro(entidade, id)
    const dadosNovos = validacao.data as unknown as Dados

    const caminho = arqAtual(entidade, id)
    const textoDisco = await this.adapter.lerTexto(caminho)
    const noDisco = textoDisco ? zAtual.safeParse(JSON.parse(textoDisco)) : null
    if (noDisco && !noDisco.success) throw new Error(`O arquivo ${caminho} está corrompido. Use "Reconstruir índices".`)
    const atualDisco = noDisco?.data ?? null

    if (opcoes.esperadoEventoId === null && atualDisco) {
      throw new Error(`Já existe um registro ${id}.`)
    }
    if (!opcoes.forcar && atualDisco && atualDisco.ultimo_evento_id !== opcoes.esperadoEventoId) {
      throw new ErroConflito(entidade, id, atualDisco.dados, atualDisco.atualizado_por, atualDisco.atualizado_em, atualDisco.ultimo_evento_id)
    }

    const em = opcoes.emIso ?? this.agora().toISOString()
    let antes: Dados | null = null
    let depois: Dados | null = dadosNovos
    if (atualDisco) {
      const dif = diferenca(atualDisco.dados, dadosNovos)
      antes = dif.antes
      depois = dif.depois
    }
    const evento = criarEvento({ entidade, registroId: id, acao, por: this.autor, em, antes, depois, motivo: opcoes.motivo })
    await this.gravarEvento(entidade, id, evento, opcoes.emLote)
    const atualNovo: Atual = {
      registro_id: id,
      versao: (atualDisco?.versao ?? 0) + 1,
      ultimo_evento_id: evento.id,
      atualizado_em: em,
      atualizado_por: this.autor,
      dados: dadosNovos,
    }
    await gravarJson(this.adapter, caminho, atualNovo)
    const { dados: _d, ...meta } = atualNovo
    void _d
    const registro: Registro<TiposEntidade[E]> = { meta, dados: validacao.data as TiposEntidade[E] }
    this.mapa(entidade).set(id, registro as never)
    if (!opcoes.emLote) {
      this.agendarIndices()
      this.notificar()
    }
    return registro
  }

  /** Avisa os outros usuários que houve uma carga em lote (importação/restauração): eles recarregam pelos índices. */
  async publicarCargaEmLote(descricao: string): Promise<void> {
    await this.salvarIndices()
    const em = this.agora().toISOString()
    const evento = criarEvento({ entidade: 'sistema', registroId: 'carga', acao: 'carga_em_lote', por: this.autor, em, antes: null, depois: { descricao }, motivo: descricao })
    await this.gravarEvento('sistema', 'carga', evento)
    this.notificar()
  }

  /** Evento sem mudança de dados (ex.: comentário em OS). */
  async registrarNota(entidade: Entidade, id: string, acao: string, texto: string): Promise<void> {
    this.garantirEscrita()
    const registro = this.mapa(entidade).get(id)
    if (!registro) throw new Error(`${id} não encontrado`)
    const em = this.agora().toISOString()
    const evento = criarEvento({ entidade, registroId: id, acao, por: this.autor, em, antes: {}, depois: {}, motivo: texto })
    await this.gravarEvento(entidade, id, evento)
    const meta = { ...registro.meta, versao: registro.meta.versao + 1, ultimo_evento_id: evento.id, atualizado_em: em, atualizado_por: this.autor }
    await gravarJson(this.adapter, arqAtual(entidade, id), { ...meta, dados: registro.dados })
    this.mapa(entidade).set(id, { meta, dados: registro.dados } as never)
    this.notificar()
  }

  private async gravarEvento(entidade: string, id: string, evento: Evento, semDiario = false): Promise<void> {
    const caminhoEvento =
      entidade === 'inventario' || entidade === 'manutencao' || entidade === 'reservas'
        ? arqEvento(entidade, id, evento.em, evento.id)
        : `${pastaHistoricoCadastro(id)}/${carimbo(evento.em)}__${evento.id.slice(0, 8)}.json`
    await gravarJson(this.adapter, caminhoEvento, evento)
    if (semDiario) return
    const ponteiro = { evento_id: evento.id, entidade, registro_id: id, em: evento.em }
    const caminhoPonteiro = arqPonteiroDiario(evento.em, evento.id)
    await gravarJson(this.adapter, caminhoPonteiro, ponteiro)
    this.eventosVistos.add(`${diaDoIso(evento.em)}/${caminhoPonteiro.split('/').pop()}`)
  }

  /* -------------------------------------------------------------- numeração */

  async proximoNumero(prefixo: 'MAN' | 'RES'): Promise<string> {
    const seq = (await lerJson<Record<string, number>>(this.adapter, ARQ_SEQUENCIAS).catch(() => null)) ?? {}
    const entidade: Entidade = prefixo === 'MAN' ? 'manutencao' : 'reservas'
    let maior = seq[prefixo] ?? 0
    for (const chave of this.mapa(entidade).keys()) {
      const n = Number(/^[A-Z]{3}-(\d{6})/.exec(chave)?.[1] ?? 0)
      if (n > maior) maior = n
    }
    let n = maior + 1
    let numero = `${prefixo}-${String(n).padStart(6, '0')}`
    while (await this.adapter.existe(`${entidade}/${numero}`)) {
      n += 1
      numero = `${prefixo}-${String(n).padStart(6, '0')}`
    }
    await gravarJson(this.adapter, ARQ_SEQUENCIAS, { ...seq, [prefixo]: n })
    return numero
  }

  /* -------------------------------------------------------------- cadastros, usuários, configurações */

  async salvarCadastro(tipo: TipoCadastro, itens: ItemCadastro[], motivo: string, versaoEsperada: number): Promise<void> {
    this.garantirEscrita()
    const caminho = arqCadastro(tipo)
    const disco = await this.lerJsonSeguro(caminho, (d) => zArquivoCadastro.parse(d))
    if (disco && disco.versao !== versaoEsperada) {
      this.cadastros[tipo] = disco
      this.notificar()
      throw new Error('Outra pessoa alterou este cadastro agora há pouco. A lista foi atualizada; refaça a alteração.')
    }
    const anteriores = disco?.itens ?? []
    const validos = zArquivoCadastro.shape.itens.parse(itens)
    const em = this.agora().toISOString()
    const novo: ArquivoCadastro = { tipo, versao: versaoEsperada + 1, atualizado_em: em, itens: validos }
    const dif = diferencaLista(anteriores, validos)
    const evento = criarEvento({ entidade: 'cadastros', registroId: tipo, acao: dif.acao, por: this.autor, em, antes: dif.antes, depois: dif.depois, motivo })
    await this.gravarEvento('cadastros', tipo, evento)
    await gravarJson(this.adapter, caminho, novo)
    this.cadastros[tipo] = novo
    this.notificar()
  }

  async salvarAliases(aliases: Alias[]): Promise<void> {
    this.garantirEscrita()
    const validos = zAlias.array().parse(aliases)
    await gravarJson(this.adapter, ARQ_ALIASES, validos)
    this.aliases = validos
  }

  async salvarUsuarios(itens: Usuario[], motivo: string): Promise<void> {
    this.garantirEscrita()
    const disco = await this.lerJsonSeguro(ARQ_USUARIOS, (d) => zArquivoUsuarios.parse(d))
    if (disco && disco.versao !== this.usuariosVersao) {
      this.usuarios = disco.itens
      this.usuariosVersao = disco.versao
      this.notificar()
      throw new Error('A lista de usuários foi alterada por outra pessoa. Atualizei a tela; refaça a alteração.')
    }
    const em = this.agora().toISOString()
    const validos = zArquivoUsuarios.shape.itens.parse(itens)
    const dif = diferencaLista(this.usuarios, validos)
    const evento = criarEvento({ entidade: 'cadastros', registroId: 'usuarios', acao: dif.acao, por: this.autor, em, antes: dif.antes, depois: dif.depois, motivo })
    await this.gravarEvento('cadastros', 'usuarios', evento)
    this.usuariosVersao += 1
    await gravarJson(this.adapter, ARQ_USUARIOS, { versao: this.usuariosVersao, atualizado_em: em, itens: validos })
    this.usuarios = validos
    this.notificar()
  }

  async salvarConfiguracoes(valores: Configuracoes): Promise<void> {
    this.garantirEscrita()
    const validos = zConfiguracoes.parse(valores)
    const em = this.agora().toISOString()
    const dif = diferenca(this.config as unknown as Dados, validos as unknown as Dados)
    const evento = criarEvento({ entidade: 'cadastros', registroId: 'configuracoes', acao: 'alterado', por: this.autor, em, antes: dif.antes, depois: dif.depois, motivo: 'Parâmetros alterados' })
    await this.gravarEvento('cadastros', 'configuracoes', evento)
    this.configVersao += 1
    await gravarJson(this.adapter, ARQ_CONFIG, { versao: this.configVersao, atualizado_em: em, valores: validos })
    this.config = validos
    this.notificar()
  }

  async lerHistoricoCadastro(tipo: string): Promise<Evento[]> {
    const pasta = pastaHistoricoCadastro(tipo)
    const eventos: Evento[] = []
    for (const arq of await this.adapter.listar(pasta)) {
      if (arq.tipo !== 'arquivo' || !/^[A-Za-z0-9_.-]+\.json$/.test(arq.nome)) continue
      const ev = await this.lerJsonSeguro(`${pasta}/${arq.nome}`, (d) => zEvento.parse(d))
      if (ev) eventos.push(ev)
    }
    return eventos.sort((a, b) => b.em.localeCompare(a.em))
  }

  /* -------------------------------------------------------------- telemetria */

  /** Grava linhas de telemetria (upsert por placa + data). Retorna quantas eram novas. */
  async salvarTelemetria(linhas: LinhaTelemetria[], importacaoId: string): Promise<{ novas: number; atualizadas: number }> {
    this.garantirEscrita()
    const porMes = new Map<string, LinhaTelemetria[]>()
    for (const linha of linhas) {
      const mes = linha.data.slice(0, 7)
      const lista = porMes.get(mes) ?? []
      lista.push(linha)
      porMes.set(mes, lista)
    }
    let novas = 0
    let atualizadas = 0
    for (const [mes, lista] of porMes) {
      const existentes = new Map((this.telemetria.get(mes) ?? []).map((l) => [`${l.placa}|${l.data}`, l]))
      for (const linha of lista) {
        const chave = `${linha.placa}|${linha.data}`
        if (existentes.has(chave)) atualizadas += 1
        else novas += 1
        existentes.set(chave, linha)
      }
      const ordenadas = [...existentes.values()].sort((a, b) => (a.placa === b.placa ? a.data.localeCompare(b.data) : a.placa.localeCompare(b.placa)))
      await gravarJson(this.adapter, arqTelemetria(mes), { mes, linhas: ordenadas })
      this.telemetria.set(mes, ordenadas)
    }
    const em = this.agora().toISOString()
    const evento = criarEvento({ entidade: 'telemetria', registroId: 'telemetria', acao: 'importada', por: this.autor, em, antes: null, depois: { novas, atualizadas, meses: [...porMes.keys()] }, motivo: importacaoId })
    await this.gravarEvento('telemetria', 'telemetria', evento)
    this.notificar()
    return { novas, atualizadas }
  }

  /* -------------------------------------------------------------- travas de edição */

  async verTrava(entidade: Entidade, id: string): Promise<Trava | null> {
    const trava = await this.lerJsonSeguro(arqTrava(entidade, id), (d) => zTrava.parse(d))
    if (!trava) return null
    if (trava.expira_em < this.agora().toISOString()) return null
    if (trava.por.id === this.autor.id) return null
    return trava
  }

  async adquirirTrava(entidade: Entidade, id: string): Promise<void> {
    if (this.somenteLeitura) return
    const agora = this.agora()
    const trava: Trava = { por: this.autor, em: agora.toISOString(), expira_em: new Date(agora.getTime() + 15 * 60_000).toISOString() }
    await gravarJson(this.adapter, arqTrava(entidade, id), trava)
  }

  async liberarTrava(entidade: Entidade, id: string): Promise<void> {
    if (this.somenteLeitura) return
    const atual = await this.lerJsonSeguro(arqTrava(entidade, id), (d) => zTrava.parse(d))
    if (atual && atual.por.id !== this.autor.id) return
    await this.adapter.remover(arqTrava(entidade, id))
  }

  /* -------------------------------------------------------------- integridade */

  async verificarIntegridadeRapida(): Promise<void> {
    const agora = this.agora().toISOString()
    for (const arq of await this.adapter.listar(PASTA_LOCKS)) {
      if (arq.tipo !== 'arquivo' || !/^[A-Za-z0-9_.-]+\.json$/.test(arq.nome)) continue
      const trava = await this.lerJsonSeguro(`${PASTA_LOCKS}/${arq.nome}`, (d) => zTrava.parse(d))
      if (trava && trava.expira_em < agora) {
        this.registrarProblema({ tipo: 'trava_vencida', caminho: `${PASTA_LOCKS}/${arq.nome}`, detalhe: `Trava de ${trava.por.nome} vencida` })
      }
    }
  }

  /** Varredura completa (pode demorar): procura cópias de conflito do OneDrive em todas as pastas de itens. */
  async verificarIntegridadeCompleta(progresso?: Progresso): Promise<void> {
    await this.verificarIntegridadeRapida()
    const entidades = ['inventario', 'manutencao', 'reservas'] as const
    for (const entidade of entidades) {
      const pastas = await this.adapter.listar(entidade)
      let i = 0
      for (const pasta of pastas) {
        i += 1
        if (i % 25 === 0) progresso?.(i, pastas.length, `Verificando ${entidade}`)
        if (pasta.tipo !== 'pasta') continue
        if (!/^[A-Za-z0-9_.-]+$/.test(pasta.nome)) {
          this.registrarProblema({ tipo: 'copia_conflito', caminho: `${entidade}/${pasta.nome}`, detalhe: 'Pasta com nome fora do padrão' })
          continue
        }
        for (const arq of await this.adapter.listar(`${entidade}/${pasta.nome}`)) {
          if (arq.tipo === 'arquivo' && pareceCopiaDeConflito(arq.nome)) {
            this.registrarProblema({ tipo: 'copia_conflito', caminho: `${entidade}/${pasta.nome}/${arq.nome}`, detalhe: 'Cópia de conflito criada pela sincronização' })
          }
        }
        if (!(await this.adapter.existe(arqAtual(entidade, pasta.nome)))) {
          this.registrarProblema({ tipo: 'sem_atual', caminho: `${entidade}/${pasta.nome}`, detalhe: 'Pasta sem atual.json' })
        }
      }
    }
    this.notificar()
  }

  async removerTravasVencidas(): Promise<number> {
    const vencidas = this.problemas.filter((p) => p.tipo === 'trava_vencida')
    for (const p of vencidas) await this.adapter.remover(p.caminho)
    this.problemas = this.problemas.filter((p) => p.tipo !== 'trava_vencida')
    this.notificar()
    return vencidas.length
  }
}

/* ------------------------------------------------------------------ auxiliares */

export function mensagemDeErro(erro: unknown): string {
  if (erro instanceof Error) return erro.message
  return String(erro)
}

function diferencaLista<T extends { id: string }>(antes: T[], depois: T[]): { acao: string; antes: Dados; depois: Dados } {
  const mapaAntes = new Map(antes.map((i) => [i.id, i]))
  const mapaDepois = new Map(depois.map((i) => [i.id, i]))
  const a: Dados = {}
  const d: Dados = {}
  let acao = 'alterado'
  for (const [id, item] of mapaDepois) {
    const anterior = mapaAntes.get(id)
    if (!anterior) {
      d[id] = item
      a[id] = null
      acao = 'criado'
    } else if (JSON.stringify(anterior) !== JSON.stringify(item)) {
      a[id] = anterior
      d[id] = item
    }
  }
  for (const [id, item] of mapaAntes) {
    if (!mapaDepois.has(id)) {
      a[id] = item
      d[id] = null
    }
  }
  return { acao, antes: a, depois: d }
}
