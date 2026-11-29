import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Abas, Botao, Campo, Cartao, Esqueleto, Pagina, Selecao, Vazio } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { BotaoExportar, DiffEvento, NOMES_ACAO, PlacaChip } from '../componentes/dominio'
import { useDerivados } from '../estado/derivados'
import { useSessao } from '../estado/sessao'
import { derivarOS, historicoTrimestral } from '../lib/calculos'
import { NOMES_TIPO_OS, TIPOS_OS, type Evento, type OrdemServico } from '../lib/esquemas'
import { formatarDataHora, formatarNumero, formatarPercentual } from '../lib/regras/formatos'
import { hojeBrasilia } from '../lib/regras/datas'

type Aba = 'trimestral' | 'oficinas' | 'sla' | 'auditoria'
const ESTILO_TOOLTIP = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 12 }

export default function Relatorios() {
  const [params, setParams] = useSearchParams()
  const aba = (params.get('aba') as Aba) || 'trimestral'
  return (
    <Pagina titulo="Relatórios">
      <Abas<Aba>
        ativa={aba}
        aoMudar={(a) => setParams({ aba: a }, { replace: true })}
        abas={[
          { id: 'trimestral', rotulo: 'Manutenções por trimestre' },
          { id: 'oficinas', rotulo: 'Desempenho das oficinas' },
          { id: 'sla', rotulo: 'SLA por locadora' },
          { id: 'auditoria', rotulo: 'Auditoria geral' },
        ]}
      />
      {aba === 'trimestral' && <Trimestral />}
      {aba === 'oficinas' && <Oficinas />}
      {aba === 'sla' && <SlaLocadora />}
      {aba === 'auditoria' && <Auditoria />}
    </Pagina>
  )
}

function anosDisponiveis(ordens: { dados: OrdemServico }[]): number[] {
  const s = new Set<number>([new Date().getFullYear()])
  for (const o of ordens) if (o.dados.data_entrada) s.add(Number(o.dados.data_entrada.slice(0, 4)))
  return [...s].sort((a, b) => b - a)
}

function Trimestral() {
  const { ctx } = useDerivados()
  const anos = anosDisponiveis(ctx.ordens)
  const [ano, setAno] = useState(anos[0] ?? new Date().getFullYear())
  const [tipo, setTipo] = useState<'todos' | OrdemServico['tipo']>('todos')
  const linhas = useMemo(() => historicoTrimestral(ctx, ano, tipo), [ctx, ano, tipo])
  const porGerente = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of linhas) m.set(l.gerente, (m.get(l.gerente) ?? 0) + l.total)
    return [...m.entries()].map(([gerente, total]) => ({ gerente, total })).sort((a, b) => b.total - a.total).slice(0, 12)
  }, [linhas])
  return (
    <div className="space-y-4">
      <Cartao
        acoes={<BotaoExportar nome={`historico-manutencao-${ano}`} titulo={`Histórico de manutenção ${ano}`} planilhas={() => [{ nome: `Histórico ${ano}`, cabecalho: ['Placa', 'Modelo', 'Fiscal', 'Gerente', 'Trim 1', 'Trim 2', 'Trim 3', 'Trim 4', `Total ${ano}`, 'Dias parado'], linhas: linhas.map((l) => [l.placa, l.modelo, l.fiscal, l.gerente, ...l.trimestres, l.total, Math.round(l.diasParado)]) }]} />}
      >
        <div className="mb-4 grid max-w-md grid-cols-2 gap-2">
          <Selecao rotulo="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))} opcoes={anos.map((a) => ({ valor: String(a), rotulo: String(a) }))} />
          <Selecao rotulo="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} opcoes={[{ valor: 'todos', rotulo: 'Todos' }, ...TIPOS_OS.map((t) => ({ valor: t, rotulo: NOMES_TIPO_OS[t] }))]} />
        </div>
        <Tabela
          legenda={`Manutenções por trimestre em ${ano}`}
          linhas={linhas}
          chave={(l) => l.placa}
          ordemInicial={{ coluna: 'total', direcao: 'desc' }}
          vazio={<Vazio titulo={`Nenhuma OS em ${ano}`} />}
          colunas={[
            { id: 'placa', titulo: 'Placa', valor: (l) => l.placa, render: (l) => <PlacaChip placa={l.placa} />, noCartao: true },
            { id: 'modelo', titulo: 'Modelo', valor: (l) => l.modelo },
            { id: 'fiscal', titulo: 'Fiscal', valor: (l) => l.fiscal },
            { id: 'gerente', titulo: 'Gerente', valor: (l) => l.gerente, noCartao: true },
            ...[0, 1, 2, 3].map((i) => ({ id: `t${i}`, titulo: `Trim ${i + 1}`, valor: (l: (typeof linhas)[number]) => l.trimestres[i] ?? 0, alinhar: 'direita' as const })),
            { id: 'total', titulo: 'Total', valor: (l) => l.total, alinhar: 'direita', noCartao: true },
            { id: 'dias', titulo: 'Dias parado', valor: (l) => Math.round(l.diasParado), alinhar: 'direita', noCartao: true },
          ]}
        />
      </Cartao>
      {porGerente.length > 0 && (
        <Cartao titulo="Manutenções por gerente">
          <div className="h-72" role="img" aria-label="Gráfico de manutenções por gerente">
            <ResponsiveContainer>
              <BarChart data={porGerente}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="gerente" stroke="var(--text-muted)" fontSize={11} interval={0} angle={-20} textAnchor="end" height={60} />
                <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                <Tooltip contentStyle={ESTILO_TOOLTIP} cursor={{ fill: 'var(--surface-2)' }} />
                <Bar isAnimationActive={false} dataKey="total" name="OS" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Cartao>
      )}
    </div>
  )
}

function Oficinas() {
  const { ctx } = useDerivados()
  const anos = anosDisponiveis(ctx.ordens)
  const [ano, setAno] = useState(anos[0] ?? new Date().getFullYear())
  const linhas = useMemo(() => {
    const ordens = ctx.ordens.filter((o) => o.dados.status === 'concluida' && o.dados.data_entrada?.startsWith(String(ano))).map((o) => derivarOS(o, ctx))
    const porPlaca = new Map<string, OrdemServico[]>()
    for (const o of ctx.ordens) if (o.dados.status !== 'cancelada') porPlaca.set(o.dados.veiculo_placa, [...(porPlaca.get(o.dados.veiculo_placa) ?? []), o.dados])
    const m = new Map<string, { nome: string; n: number; horas: number; vencidas: number; retrabalho: number }>()
    for (const o of ordens) {
      const d = o.registro.dados
      const nome = ctx.nome('oficinas', d.oficina_id)
      const r = m.get(nome) ?? { nome, n: 0, horas: 0, vencidas: 0, retrabalho: 0 }
      r.n += 1
      r.horas += o.horas ?? 0
      if (o.sla === 'vencido') r.vencidas += 1
      // retrabalho: a mesma placa voltou para a oficina em até 15 dias após a saída
      const saida = d.data_saida ? Date.parse(d.data_saida) : null
      if (saida && (porPlaca.get(d.veiculo_placa) ?? []).some((x) => x.numero !== d.numero && x.data_entrada && Date.parse(x.data_entrada) > saida && Date.parse(x.data_entrada) - saida <= 15 * 86_400_000)) r.retrabalho += 1
      m.set(nome, r)
    }
    return [...m.values()]
  }, [ctx, ano])
  return (
    <Cartao acoes={<BotaoExportar nome={`oficinas-${ano}`} titulo={`Desempenho das oficinas ${ano}`} planilhas={() => [{ nome: 'Oficinas', cabecalho: ['Oficina', 'OS concluídas', 'Horas médias', '% fora do SLA', 'Retrabalho (≤ 15 dias)'], linhas: linhas.map((l) => [l.nome, l.n, Math.round(l.horas / l.n), Math.round((l.vencidas / l.n) * 100), l.retrabalho]) }]} />}>
      <div className="mb-4 max-w-40">
        <Selecao rotulo="Ano" value={ano} onChange={(e) => setAno(Number(e.target.value))} opcoes={anos.map((a) => ({ valor: String(a), rotulo: String(a) }))} />
      </div>
      <Tabela
        legenda="Desempenho das oficinas"
        linhas={linhas}
        chave={(l) => l.nome}
        ordemInicial={{ coluna: 'n', direcao: 'desc' }}
        vazio={<Vazio titulo="Nenhuma OS concluída no ano" />}
        colunas={[
          { id: 'nome', titulo: 'Oficina', valor: (l) => l.nome, noCartao: true },
          { id: 'n', titulo: 'OS concluídas', valor: (l) => l.n, alinhar: 'direita', noCartao: true },
          { id: 'h', titulo: 'Horas médias', valor: (l) => Math.round(l.horas / l.n), alinhar: 'direita', noCartao: true },
          { id: 'v', titulo: 'Fora do SLA', valor: (l) => l.vencidas / l.n, render: (l) => formatarPercentual(l.vencidas / l.n), alinhar: 'direita' },
          { id: 'r', titulo: 'Retrabalho ≤ 15 dias', valor: (l) => l.retrabalho, alinhar: 'direita', noCartao: true },
        ]}
      />
    </Cartao>
  )
}

function SlaLocadora() {
  const { ctx } = useDerivados()
  const linhas = useMemo(() => {
    const m = new Map<string, { chave: string; locadora: string; mes: string; n: number; noPrazo: number }>()
    for (const o of ctx.ordens) {
      if (o.dados.status !== 'concluida' || !o.dados.data_saida) continue
      const d = derivarOS(o, ctx)
      const mes = hojeBrasilia(new Date(o.dados.data_saida)).slice(0, 7)
      const locadora = ctx.nome('locadoras', o.dados.locadora_id)
      const chave = `${locadora}|${mes}`
      const r = m.get(chave) ?? { chave, locadora, mes, n: 0, noPrazo: 0 }
      r.n += 1
      if (d.sla !== 'vencido') r.noPrazo += 1
      m.set(chave, r)
    }
    return [...m.values()]
  }, [ctx])
  return (
    <Cartao acoes={<BotaoExportar nome="sla-locadora" titulo="SLA por locadora por mês" planilhas={() => [{ nome: 'SLA', cabecalho: ['Locadora', 'Mês', 'OS concluídas', 'No SLA', '% no SLA'], linhas: linhas.map((l) => [l.locadora, l.mes, l.n, l.noPrazo, Math.round((l.noPrazo / l.n) * 100)]) }]} />}>
      <Tabela
        legenda="SLA por locadora por mês"
        linhas={linhas}
        chave={(l) => l.chave}
        ordemInicial={{ coluna: 'mes', direcao: 'desc' }}
        vazio={<Vazio titulo="Nenhuma OS concluída" />}
        colunas={[
          { id: 'loc', titulo: 'Locadora', valor: (l) => l.locadora, noCartao: true },
          { id: 'mes', titulo: 'Mês', valor: (l) => l.mes, render: (l) => `${l.mes.slice(5)}/${l.mes.slice(0, 4)}`, noCartao: true },
          { id: 'n', titulo: 'OS concluídas', valor: (l) => l.n, alinhar: 'direita' },
          { id: 'p', titulo: '% no SLA (≤ 96h)', valor: (l) => l.noPrazo / l.n, render: (l) => <span className={l.noPrazo / l.n < 0.7 ? 'font-semibold text-perigo' : ''}>{formatarPercentual(l.noPrazo / l.n)}</span>, alinhar: 'direita', noCartao: true },
        ]}
      />
    </Cartao>
  )
}

function Auditoria() {
  const base = useSessao((s) => s.base)
  const versao = useSessao((s) => s.versao)
  const [eventos, setEventos] = useState<Evento[] | null>(null)
  const [usuario, setUsuario] = useState('')
  const [entidade, setEntidade] = useState('')
  const [acao, setAcao] = useState('')
  const [de, setDe] = useState(hojeBrasilia(new Date(Date.now() - 30 * 86_400_000)))
  const [ate, setAte] = useState(hojeBrasilia())
  useEffect(() => {
    if (!base) return
    let vivo = true
    setEventos(null)
    void base.eventosRecentes({ desde: de, ate, limite: 3000 }).then((e) => vivo && setEventos(e))
    return () => {
      vivo = false
    }
  }, [base, versao, de, ate])
  const filtrados = (eventos ?? []).filter((e) => (!usuario || e.por.id === usuario) && (!entidade || e.entidade === entidade) && (!acao || e.acao === acao))
  const autores = [...new Map((eventos ?? []).map((e) => [e.por.id, e.por.nome])).entries()]
  const acoes = [...new Set((eventos ?? []).map((e) => e.acao))]
  const link = (e: Evento) => (e.entidade === 'inventario' ? `/veiculos/${e.registro_id}` : e.entidade === 'manutencao' ? `/manutencoes/${e.registro_id}` : e.entidade === 'reservas' ? '/reservas' : '/cadastros')
  return (
    <Cartao
      titulo="Todas as alterações"
      acoes={<BotaoExportar nome="auditoria" titulo={`Auditoria ${de} a ${ate}`} planilhas={() => [{ nome: 'Auditoria', cabecalho: ['Data e hora', 'Quem', 'Área', 'Item', 'Ação', 'Campos alterados', 'Motivo'], linhas: filtrados.map((e) => [formatarDataHora(e.em), e.por.nome, e.entidade, e.registro_id, NOMES_ACAO[e.acao] ?? e.acao, e.antes === null ? 'registro completo' : Object.keys(e.depois ?? {}).join(', '), e.motivo]) }]} />}
    >
      <p className="mb-3 text-xs text-texto-2">Importações em lote aparecem como um único evento “Carga em lote”; o detalhe de cada item fica no histórico do próprio item.</p>
      <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Campo rotulo="De" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
        <Campo rotulo="Até" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        <Selecao rotulo="Usuário" value={usuario} onChange={(e) => setUsuario(e.target.value)} vazio="Todos" opcoes={autores.map(([id, nome]) => ({ valor: id, rotulo: nome }))} />
        <Selecao
          rotulo="Área"
          value={entidade}
          onChange={(e) => setEntidade(e.target.value)}
          vazio="Todas"
          opcoes={[
            { valor: 'inventario', rotulo: 'Veículos' },
            { valor: 'manutencao', rotulo: 'Manutenção' },
            { valor: 'reservas', rotulo: 'Reservas' },
            { valor: 'cadastros', rotulo: 'Cadastros/usuários' },
            { valor: 'telemetria', rotulo: 'Telemetria' },
            { valor: 'sistema', rotulo: 'Sistema' },
          ]}
        />
        <Selecao rotulo="Ação" value={acao} onChange={(e) => setAcao(e.target.value)} vazio="Todas" opcoes={acoes.map((a) => ({ valor: a, rotulo: NOMES_ACAO[a] ?? a }))} />
      </div>
      {eventos === null ? (
        <Esqueleto />
      ) : filtrados.length === 0 ? (
        <Vazio titulo="Nenhuma alteração no período" />
      ) : (
        <ul className="divide-y divide-borda">
          {filtrados.slice(0, 500).map((e) => (
            <li key={e.id} className="py-2.5">
              <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="text-xs text-texto-2">{formatarDataHora(e.em)}</span>
                <span className="font-medium">{e.por.nome}</span>
                <span>{(NOMES_ACAO[e.acao] ?? e.acao).toLowerCase()}</span>
                <Link to={link(e)} className="font-mono text-[13px] text-primaria hover:underline">
                  {e.registro_id}
                </Link>
              </div>
              {e.motivo && <p className="text-xs text-texto-2">{e.motivo}</p>}
              <DiffEvento evento={e} />
            </li>
          ))}
          {filtrados.length > 500 && <li className="py-2 text-center text-xs text-texto-2">Mostrando 500 de {formatarNumero(filtrados.length)}. Exporte para ver tudo ou reduza o período.</li>}
        </ul>
      )}
      <div className="mt-3">
        <Botao tamanho="sm" variante="fantasma" onClick={() => setDe(hojeBrasilia(new Date(Date.now() - 365 * 86_400_000)))}>
          Últimos 12 meses
        </Botao>
      </div>
    </Cartao>
  )
}
