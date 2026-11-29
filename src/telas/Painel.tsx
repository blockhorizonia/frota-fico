import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Car, CalendarClock, KeySquare, RefreshCcw, UserX, Wrench } from 'lucide-react'
import { Botao, Cartao, Filtros, Pagina, Selecao, Vazio, BarraProgresso } from '../componentes/ui'
import { CartaoKpi, DiffEvento, NOMES_ACAO, PlacaChip } from '../componentes/dominio'
import { useDerivados, usePermissoes } from '../estado/derivados'
import { useSessao } from '../estado/sessao'
import { calcularPainel, FILTROS_VAZIOS, type FiltrosPainel, type LinhaQuebra } from '../lib/calculos'
import { NOMES_STATUS_VEICULO, type Evento, type StatusVeiculo } from '../lib/esquemas'
import { formatarNumero, formatarPercentual, tempoRelativo } from '../lib/regras/formatos'

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

function lerFiltros(p: URLSearchParams): FiltrosPainel {
  const n = (k: string) => (p.get(k) ? Number(p.get(k)) : null)
  return { ano: n('ano'), mes: n('mes'), fiscal: p.get('fiscal'), gerencia: p.get('gerencia'), locadora: p.get('locadora'), base: p.get('base') }
}

const ESTILO_TOOLTIP = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 12 }

export default function Painel() {
  const [params, setParams] = useSearchParams()
  const { ctx, veiculos } = useDerivados()
  const permissoes = usePermissoes()
  const chaveParams = params.toString()
  const gerenciaFixa = permissoes.filtraGerencia?.[0] ?? null
  const filtrosUrl = useMemo(() => lerFiltros(new URLSearchParams(chaveParams)), [chaveParams])
  const filtros: FiltrosPainel = useMemo(() => (gerenciaFixa && !filtrosUrl.gerencia ? { ...filtrosUrl, gerencia: gerenciaFixa } : filtrosUrl), [filtrosUrl, gerenciaFixa])
  const painel = useMemo(() => calcularPainel(ctx, veiculos, filtros), [ctx, veiculos, filtros])
  const [verTabela, setVerTabela] = useState(false)

  const anos = useMemo(() => {
    const s = new Set<number>()
    for (const o of ctx.ordens) if (o.dados.data_entrada) s.add(Number(o.dados.data_entrada.slice(0, 4)))
    s.add(new Date().getFullYear())
    return [...s].sort((a, b) => b - a)
  }, [ctx.ordens])

  const mudar = (chave: keyof FiltrosPainel, valor: string) => {
    const novo = new URLSearchParams(params)
    if (valor) novo.set(chave, valor)
    else novo.delete(chave)
    if (chave === 'ano' && !valor) novo.delete('mes')
    setParams(novo, { replace: true })
  }
  const limpo = JSON.stringify(filtrosUrl) === JSON.stringify(FILTROS_VAZIOS)
  const link = (extra: string) => `/manutencoes?${extra}`
  const percentualManut = painel.frotaTotal > 0 ? painel.emManutencao / painel.frotaTotal : null

  if (ctx.veiculos.length === 0) {
    return (
      <Pagina titulo="Painel">
        <Cartao>
          <Vazio
            titulo="Nenhum veículo cadastrado ainda"
            texto="Comece importando a planilha atual ou cadastrando o primeiro veículo."
            icone={<Car className="size-10" />}
            acao={
              <div className="flex flex-wrap justify-center gap-2">
                {permissoes.configuracoes && (
                  <Link to="/importacao" className="inline-flex h-10 items-center rounded-campo bg-primaria px-4 text-sm font-medium text-sobre-primaria">
                    Importar planilha
                  </Link>
                )}
                {permissoes.editarVeiculos && (
                  <Link to="/veiculos?novo=1" className="inline-flex h-10 items-center rounded-campo border border-borda px-4 text-sm font-medium">
                    Cadastrar veículo
                  </Link>
                )}
              </div>
            }
          />
        </Cartao>
      </Pagina>
    )
  }

  return (
    <Pagina titulo="Painel executivo" subtitulo={limpo ? 'Situação atual da frota' : 'Filtrado'}>
      <div className="-mx-4 mb-6 border-b border-borda bg-fundo/95 px-4 pt-3 backdrop-blur md:sticky md:top-[59px] md:z-10 md:-mx-8 md:px-8">
        <Filtros ativos={Object.values(filtrosUrl).filter((v) => v !== null).length}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <Selecao rotulo="Ano" value={filtros.ano ?? ''} onChange={(e) => mudar('ano', e.target.value)} vazio="Todos" opcoes={anos.map((a) => ({ valor: String(a), rotulo: String(a) }))} />
          <Selecao rotulo="Mês" value={filtros.mes ?? ''} onChange={(e) => mudar('mes', e.target.value)} vazio="Todos" disabled={!filtros.ano} opcoes={MESES.map((m, i) => ({ valor: String(i + 1), rotulo: m }))} />
          <Selecao rotulo="Fiscal" value={filtros.fiscal ?? ''} onChange={(e) => mudar('fiscal', e.target.value)} vazio="Todos" opcoes={ctx.usuarios.filter((u) => u.perfil === 'fiscal').map((u) => ({ valor: u.id, rotulo: u.nome }))} />
          <Selecao rotulo="Gerência" value={filtros.gerencia ?? ''} onChange={(e) => mudar('gerencia', e.target.value)} vazio="Todas" opcoes={ctx.cadastros.gerencias.map((g) => ({ valor: g.id, rotulo: g.nome }))} />
          <Selecao rotulo="Locadora" value={filtros.locadora ?? ''} onChange={(e) => mudar('locadora', e.target.value)} vazio="Todas" opcoes={ctx.cadastros.locadoras.map((g) => ({ valor: g.id, rotulo: g.nome }))} />
          <Selecao rotulo="Base" value={filtros.base ?? ''} onChange={(e) => mudar('base', e.target.value)} vazio="Todas" opcoes={ctx.cadastros.bases.map((g) => ({ valor: g.id, rotulo: g.nome }))} />
          <div className="flex items-end">
            <Botao className="w-full" onClick={() => setParams(new URLSearchParams(), { replace: true })} disabled={limpo} icone={<RefreshCcw className="size-4" aria-hidden />}>
              Limpar
            </Botao>
          </div>
        </div>
        </Filtros>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <CartaoKpi titulo="Frota total" valor={formatarNumero(painel.frotaTotal)} icone={<Car className="size-5" />} link="/veiculos" detalhe={painel.frotaPorLocadora.map((l) => `${l.nome} ${l.total}`).join(' · ')} />
        <CartaoKpi titulo="Em manutenção" valor={painel.emManutencao} icone={<Wrench className="size-5" />} link={link('aba=tabela&status=abertas')} detalhe={`${formatarPercentual(percentualManut)} da frota`} />
        <CartaoKpi titulo="SLA vencido (> 96h)" valor={painel.slaVencido} tom={painel.slaVencido > 0 ? 'perigo' : undefined} icone={<AlertTriangle className="size-5" />} link={link('aba=tabela&sla=vencido')} detalhe="OS abertas além do prazo" />
        <CartaoKpi titulo="Reservas ativas" valor={painel.reservasAtivas} icone={<KeySquare className="size-5" />} link="/reservas" detalhe={`${painel.osSemReserva} OS aberta(s) sem reserva`} />
        <CartaoKpi titulo="Disponíveis para troca" valor={painel.paraTroca} icone={<RefreshCcw className="size-5" />} link="/contratos?troca=necessaria" detalhe="≥ 730 dias de contrato" />
        <CartaoKpi titulo="Preventivas vencidas" valor={painel.preventivasVencidas} tom={painel.preventivasVencidas > 0 ? 'alerta' : undefined} icone={<CalendarClock className="size-5" />} link="/preventivas" />
        <CartaoKpi titulo="Usuários sem carro" valor={painel.semCarro} tom={painel.semCarro > 0 ? 'alerta' : undefined} icone={<UserX className="size-5" />} link={link('aba=tabela&semreserva=1')} detalhe="OS aberta sem reserva" />
      </div>

      <div className="trilho my-6" aria-hidden />

      <div className="grid gap-4 xl:grid-cols-2">
        <Cartao titulo="Por fiscal">
          <TabelaQuebra linhas={painel.porFiscal} legenda="Situação por fiscal" chaveFiltro="fiscal" />
        </Cartao>
        <Cartao titulo="Por gerente direto">
          <TabelaQuebra linhas={painel.porGerente} legenda="Situação por gerente direto" />
        </Cartao>
      </div>

      <div className="mt-4 flex justify-end">
        <Botao tamanho="sm" variante="fantasma" onClick={() => setVerTabela((v) => !v)}>
          {verTabela ? 'Ver gráficos' : 'Ver gráficos como tabela'}
        </Botao>
      </div>
      <div className="mt-2 grid gap-4 xl:grid-cols-2">
        <Cartao titulo={`Top 10 veículos com mais OS em ${filtros.ano ?? new Date().getFullYear()}`}>
          {painel.top10.length === 0 ? (
            <Vazio titulo="Sem OS no período" />
          ) : verTabela ? (
            <TabelaSimples cabecalho={['Placa', 'Preventivas', 'Corretivas', 'Total']} linhas={painel.top10.map((t) => [t.placa, t.preventiva, t.corretiva, t.total])} />
          ) : (
            <div className="h-80" role="img" aria-label="Gráfico de barras dos veículos com mais ordens de serviço">
              <ResponsiveContainer>
                <BarChart data={painel.top10} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" />
                  <XAxis type="number" allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                  <YAxis type="category" dataKey="placa" width={72} stroke="var(--text-muted)" fontSize={12} fontFamily="JetBrains Mono" />
                  <Tooltip contentStyle={ESTILO_TOOLTIP} cursor={{ fill: 'var(--surface-2)' }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar isAnimationActive={false} dataKey="preventiva" name="Preventiva" stackId="a" fill="var(--chart-2)" />
                  <Bar isAnimationActive={false} dataKey="corretiva" name="Corretiva" stackId="a" fill="var(--chart-1)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Cartao>
        <Cartao titulo="OS abertas × concluídas (12 meses)">
          {verTabela ? (
            <TabelaSimples cabecalho={['Mês', 'Abertas', 'Concluídas']} linhas={painel.mensal.map((m) => [rotuloMes(m.mes), m.abertas, m.concluidas])} />
          ) : (
            <div className="h-80" role="img" aria-label="Gráfico de linhas de OS abertas e concluídas por mês">
              <ResponsiveContainer>
                <LineChart data={painel.mensal.map((m) => ({ ...m, rotulo: rotuloMes(m.mes) }))} margin={{ right: 16 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="rotulo" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip contentStyle={ESTILO_TOOLTIP} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line isAnimationActive={false} type="monotone" dataKey="abertas" name="Abertas" stroke="var(--chart-1)" strokeWidth={2} dot={false} />
                  <Line isAnimationActive={false} type="monotone" dataKey="concluidas" name="Concluídas" stroke="var(--chart-4)" strokeWidth={2} dot={false} strokeDasharray="5 3" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Cartao>
        <Cartao titulo="Tempo médio de reparo por oficina">
          {painel.oficinas.length === 0 ? (
            <Vazio titulo="Sem OS concluídas no período" />
          ) : verTabela ? (
            <TabelaSimples cabecalho={['Oficina', 'Horas médias', 'OS']} linhas={painel.oficinas.map((o) => [o.nome, Math.round(o.horasMedias), o.quantidade])} />
          ) : (
            <div className="h-80" role="img" aria-label="Gráfico de barras do tempo médio de reparo por oficina">
              <ResponsiveContainer>
                <BarChart data={painel.oficinas.map((o) => ({ ...o, horas: Math.round(o.horasMedias) }))} margin={{ right: 16 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="nome" stroke="var(--text-muted)" fontSize={11} interval={0} angle={-25} textAnchor="end" height={70} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} unit="h" />
                  <Tooltip contentStyle={ESTILO_TOOLTIP} cursor={{ fill: 'var(--surface-2)' }} formatter={(v) => [`${String(v)} h`, 'Média']} />
                  <Bar isAnimationActive={false} dataKey="horas" name="Horas" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Cartao>
        <div className="grid gap-4 sm:grid-cols-2">
          <Cartao titulo="Frota por status">
            {verTabela ? (
              <TabelaSimples cabecalho={['Status', 'Veículos']} linhas={painel.statusFrota.map((s) => [NOMES_STATUS_VEICULO[s.status as StatusVeiculo], s.total])} />
            ) : (
              <div className="h-64" role="img" aria-label="Gráfico de rosca da frota por status">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie isAnimationActive={false} data={painel.statusFrota.map((s) => ({ nome: NOMES_STATUS_VEICULO[s.status as StatusVeiculo], total: s.total }))} dataKey="total" nameKey="nome" innerRadius="55%" outerRadius="80%" paddingAngle={2}>
                      {painel.statusFrota.map((s, i) => (
                        <Cell key={s.status} fill={`var(--chart-${(i % 6) + 1})`} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={ESTILO_TOOLTIP} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Cartao>
          <Cartao titulo="OS concluídas no SLA por locadora">
            {painel.slaPorLocadora.length === 0 ? (
              <Vazio titulo="Sem OS concluídas" />
            ) : (
              <ul className="space-y-3">
                {painel.slaPorLocadora.map((l) => (
                  <li key={l.nome}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{l.nome}</span>
                      <span className="num font-medium">
                        {formatarPercentual(l.percentual)} <span className="text-xs text-texto-2">({l.concluidas})</span>
                      </span>
                    </div>
                    <BarraProgresso valor={l.percentual} rotulo={`${l.nome}: ${formatarPercentual(l.percentual)} no SLA`} tom={l.percentual < 0.7 ? 'perigo' : l.percentual < 0.9 ? 'alerta' : 'ok'} />
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </div>
      </div>

      <div className="mt-4">
        <AtividadeRecente />
      </div>
    </Pagina>
  )
}

function rotuloMes(chave: string): string {
  return `${MESES[Number(chave.slice(5, 7)) - 1]}/${chave.slice(2, 4)}`
}

function TabelaQuebra({ linhas, legenda, chaveFiltro }: { linhas: LinhaQuebra[]; legenda: string; chaveFiltro?: 'fiscal' }) {
  const [params, setParams] = useSearchParams()
  if (linhas.length === 0) return <Vazio titulo="Sem dados" />
  const total = linhas.reduce((a, l) => ({ frota: a.frota + l.frota, em: a.em + l.emManutencao, sla: a.sla + l.slaVencido, res: a.res + l.reservas }), { frota: 0, em: 0, sla: 0, res: 0 })
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{legenda}</caption>
        <thead>
          <tr className="border-b border-borda text-left text-xs uppercase tracking-wide text-texto-2">
            <th scope="col" className="py-2 pr-2 font-medium">
              Nome
            </th>
            <th scope="col" className="px-2 text-right font-medium">
              Frota
            </th>
            <th scope="col" className="px-2 text-right font-medium">
              Manut.
            </th>
            <th scope="col" className="px-2 text-right font-medium">
              SLA venc.
            </th>
            <th scope="col" className="px-2 text-right font-medium">
              Reservas
            </th>
            <th scope="col" className="w-36 pl-2 font-medium">
              % manut.
            </th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id} className="border-b border-borda last:border-0">
              <td className="py-2 pr-2">
                {chaveFiltro && l.id !== '__sem__' ? (
                  <button
                    type="button"
                    className="text-left text-primaria hover:underline"
                    onClick={() => {
                      const p = new URLSearchParams(params)
                      p.set(chaveFiltro, l.id)
                      setParams(p, { replace: true })
                    }}
                  >
                    {l.nome}
                  </button>
                ) : (
                  l.nome
                )}
              </td>
              <td className="num px-2 text-right">{l.frota}</td>
              <td className="num px-2 text-right">{l.emManutencao}</td>
              <td className={`num px-2 text-right ${l.slaVencido > 0 ? 'font-semibold text-perigo' : ''}`}>{l.slaVencido}</td>
              <td className="num px-2 text-right">{l.reservas}</td>
              <td className="pl-2">
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <BarraProgresso valor={Math.min(1, l.percentual ?? 0)} rotulo={`${l.nome}: ${formatarPercentual(l.percentual)}`} tom={(l.percentual ?? 0) > 0.2 ? 'alerta' : 'info'} />
                  </div>
                  <span className="num w-12 text-right text-xs">{formatarPercentual(l.percentual)}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-borda font-semibold">
            <td className="py-2 pr-2">Total</td>
            <td className="num px-2 text-right">{total.frota}</td>
            <td className="num px-2 text-right">{total.em}</td>
            <td className="num px-2 text-right">{total.sla}</td>
            <td className="num px-2 text-right">{total.res}</td>
            <td className="num pl-2 text-xs">{formatarPercentual(total.frota ? total.em / total.frota : null)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

function TabelaSimples({ cabecalho, linhas }: { cabecalho: string[]; linhas: (string | number)[][] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-borda text-left text-xs uppercase text-texto-2">
          {cabecalho.map((c, i) => (
            <th key={c} scope="col" className={`py-2 font-medium ${i > 0 ? 'text-right' : ''}`}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={i} className="border-b border-borda last:border-0">
            {l.map((v, j) => (
              <td key={j} className={`py-1.5 ${j > 0 ? 'num text-right' : ''}`}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function AtividadeRecente() {
  const base = useSessao((s) => s.base)
  const versao = useSessao((s) => s.versao)
  const [eventos, setEventos] = useState<Evento[] | null>(null)
  useEffect(() => {
    if (!base) return
    let vivo = true
    base
      .eventosRecentes({ dias: 14, limite: 20 })
      .then((e) => vivo && setEventos(e))
      .catch(() => vivo && setEventos([]))
    return () => {
      vivo = false
    }
  }, [base, versao])
  const link = (e: Evento) =>
    e.entidade === 'inventario' ? `/veiculos/${e.registro_id}` : e.entidade === 'manutencao' ? `/manutencoes/${e.registro_id}` : e.entidade === 'reservas' ? '/reservas' : '/relatorios?aba=auditoria'
  return (
    <Cartao titulo="Atividade recente" acoes={<Link to="/relatorios?aba=auditoria" className="text-sm text-primaria hover:underline">Ver auditoria completa</Link>}>
      {eventos === null ? (
        <p className="text-sm text-texto-2">Carregando…</p>
      ) : eventos.length === 0 ? (
        <Vazio titulo="Nenhuma alteração nos últimos 14 dias" />
      ) : (
        <ul className="divide-y divide-borda">
          {eventos.map((e) => (
            <li key={e.id} className="py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-medium">{e.por.nome}</span>
                <span className="text-texto-2">{(NOMES_ACAO[e.acao] ?? e.acao).toLowerCase()}</span>
                {e.entidade === 'inventario' ? (
                  <PlacaChip placa={e.registro_id} />
                ) : (
                  <Link to={link(e)} className="font-mono text-[13px] text-primaria hover:underline">
                    {e.registro_id}
                  </Link>
                )}
                <span className="ml-auto text-xs text-texto-2">{tempoRelativo(e.em)}</span>
              </div>
              {e.motivo && <p className="text-xs text-texto-2">{e.motivo}</p>}
              <DiffEvento evento={e} />
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  )
}
