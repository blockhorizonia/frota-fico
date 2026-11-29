import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Columns3, KeySquare, List, MoreHorizontal, Plus, Wrench } from 'lucide-react'
import { Abas, Botao, Campo, Cartao, Filtros, Pagina, Selecao, Vazio, cx } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { BadgeOS, BadgeSla, BotaoExportar, PlacaChip } from '../componentes/dominio'
import { useDerivados, usePermissoes } from '../estado/derivados'
import { derivarOS, type OSDerivada } from '../lib/calculos'
import { NOMES_STATUS_OS, NOMES_TIPO_OS, STATUS_OS, TIPOS_OS, type StatusOS } from '../lib/esquemas'
import { formatarCentavos, formatarData, formatarDataHora, formatarHoras } from '../lib/regras/formatos'
import { GavetaNovaOS, ModalStatusOS, PROXIMOS_STATUS } from './OSComponentes'

type Visao = 'kanban' | 'tabela'
const COLUNAS_KANBAN: StatusOS[] = ['agendada', 'em_andamento', 'aguardando_peca', 'concluida']

export default function Manutencoes() {
  const { ctx } = useDerivados()
  const permissoes = usePermissoes()
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const visao: Visao = params.get('aba') === 'tabela' ? 'tabela' : 'kanban'
  const [busca, setBusca] = useState('')
  const [status, setStatus] = useState(params.get('status') ?? '')
  const [sla, setSla] = useState(params.get('sla') ?? '')
  const [tipo, setTipo] = useState('')
  const [fiscal, setFiscal] = useState('')
  const [locadora, setLocadora] = useState('')
  const [oficina, setOficina] = useState('')
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [semReserva, setSemReserva] = useState(params.get('semreserva') === '1')
  const [mover, setMover] = useState<{ numero: string; para: StatusOS } | null>(null)

  const derivadas = useMemo(() => ctx.ordens.map((o) => derivarOS(o, ctx)), [ctx])
  const comReserva = useMemo(() => new Set(ctx.reservas.filter((r) => r.dados.status === 'ativa').map((r) => r.dados.os_numero)), [ctx.reservas])
  const veiculos = useMemo(() => new Map(ctx.veiculos.map((v) => [v.dados.placa, v.dados])), [ctx.veiculos])

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase()
    const limite30 = new Date(Date.now() - 30 * 86_400_000).toISOString()
    return derivadas.filter((o) => {
      const d = o.registro.dados
      const v = veiculos.get(d.veiculo_placa)
      if (permissoes.filtraGerencia?.length && (!v?.gerencia_id || !permissoes.filtraGerencia.includes(v.gerencia_id))) return false
      if (status === 'abertas' && !o.aberta) return false
      if (status && status !== 'abertas' && d.status !== status) return false
      if (sla && o.sla !== sla) return false
      if (tipo && d.tipo !== tipo) return false
      if (fiscal && d.fiscal_usuario_id !== fiscal) return false
      if (locadora && d.locadora_id !== locadora) return false
      if (oficina && d.oficina_id !== oficina) return false
      if (de && (d.data_entrada ?? d.data_agendada ?? '') < `${de}T00:00`) return false
      if (ate && (d.data_entrada ?? d.data_agendada ?? '') > `${ate}T23:59:59`) return false
      if (semReserva && (!o.aberta || comReserva.has(d.numero))) return false
      if (visao === 'kanban' && d.status === 'concluida' && (d.data_saida ?? '') < limite30 && !status) return false
      if (visao === 'kanban' && d.status === 'cancelada') return false
      if (t && !`${d.numero} ${d.veiculo_placa} ${d.descricao} ${ctx.nome('oficinas', d.oficina_id)}`.toLowerCase().includes(t)) return false
      return true
    })
  }, [derivadas, busca, status, sla, tipo, fiscal, locadora, oficina, de, ate, semReserva, visao, comReserva, veiculos, ctx, permissoes.filtraGerencia])

  const mudarVisao = (v: Visao) => {
    const p = new URLSearchParams(params)
    p.set('aba', v)
    setParams(p, { replace: true })
  }
  const novaAberta = params.get('nova') === '1'
  const fecharNova = () => {
    const p = new URLSearchParams(params)
    p.delete('nova')
    p.delete('placa')
    setParams(p, { replace: true })
  }

  return (
    <Pagina
      titulo="Manutenções"
      subtitulo={`${filtradas.length} ordem(ns) de serviço`}
      acoes={
        <>
          <BotaoExportar
            nome="manutencoes"
            titulo="Ordens de serviço"
            planilhas={() => [
              {
                nome: 'OS',
                cabecalho: ['OS', 'Placa', 'Tipo', 'Status', 'Descrição', 'Oficina', 'Pacote', 'Locadora', 'Fiscal', 'Entrada', 'Saída', 'Horas', 'SLA', 'KM', 'Custo (R$)', 'Responsável ação', 'Reserva ativa', 'Observações'],
                linhas: filtradas.map((o) => {
                  const d = o.registro.dados
                  return [
                    d.numero,
                    d.veiculo_placa,
                    NOMES_TIPO_OS[d.tipo],
                    NOMES_STATUS_OS[d.status],
                    d.descricao,
                    ctx.nome('oficinas', d.oficina_id),
                    ctx.nome('pacotes', d.pacote_id),
                    ctx.nome('locadoras', d.locadora_id),
                    ctx.nomeUsuario(d.fiscal_usuario_id),
                    formatarDataHora(d.data_entrada),
                    formatarDataHora(d.data_saida),
                    o.horas !== null ? Math.round(o.horas) : null,
                    o.sla,
                    d.km_entrada,
                    d.custo_reembolsavel_centavos !== null ? d.custo_reembolsavel_centavos / 100 : null,
                    d.responsavel_acao,
                    comReserva.has(d.numero) ? 'Sim' : 'Não',
                    d.observacoes,
                  ]
                }),
              },
            ]}
          />
          {!permissoes.somenteLeitura && permissoes.perfil !== 'gerente' && permissoes.perfil !== 'leitura' && (
            <Botao
              variante="primario"
              icone={<Plus className="size-4" aria-hidden />}
              onClick={() => {
                const p = new URLSearchParams(params)
                p.set('nova', '1')
                setParams(p)
              }}
            >
              Nova OS
            </Botao>
          )}
        </>
      }
    >
      <Cartao>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Abas<Visao>
            ativa={visao}
            aoMudar={mudarVisao}
            abas={[
              { id: 'kanban', rotulo: 'Quadro' },
              { id: 'tabela', rotulo: 'Tabela' },
            ]}
          />
          <span className="hidden text-xs text-texto-2 md:inline">
            {visao === 'kanban' ? <Columns3 className="mr-1 inline size-3" aria-hidden /> : <List className="mr-1 inline size-3" aria-hidden />}
            {visao === 'kanban' ? 'Arraste os cartões ou use o menu “Mover para”' : 'Clique na linha para abrir a OS'}
          </span>
        </div>
        <Filtros ativos={[busca, status, sla, tipo, fiscal, locadora, oficina, de, ate].filter(Boolean).length + (semReserva ? 1 : 0)}>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-10">
          <Campo rotulo="Buscar" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="OS, placa, texto" className="xl:col-span-2" />
          <Selecao rotulo="Status" value={status} onChange={(e) => setStatus(e.target.value)} vazio="Todos" opcoes={[{ valor: 'abertas', rotulo: 'Abertas (na oficina)' }, ...STATUS_OS.map((s) => ({ valor: s, rotulo: NOMES_STATUS_OS[s] }))]} />
          <Selecao
            rotulo="SLA"
            value={sla}
            onChange={(e) => setSla(e.target.value)}
            vazio="Todos"
            opcoes={[
              { valor: 'vencido', rotulo: 'Vencido' },
              { valor: 'atencao', rotulo: 'Atenção' },
              { valor: 'no_prazo', rotulo: 'No prazo' },
            ]}
          />
          <Selecao rotulo="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} vazio="Todos" opcoes={TIPOS_OS.map((t) => ({ valor: t, rotulo: NOMES_TIPO_OS[t] }))} />
          <Selecao rotulo="Fiscal" value={fiscal} onChange={(e) => setFiscal(e.target.value)} vazio="Todos" opcoes={ctx.usuarios.filter((u) => u.perfil === 'fiscal').map((u) => ({ valor: u.id, rotulo: u.nome }))} />
          <Selecao rotulo="Locadora" value={locadora} onChange={(e) => setLocadora(e.target.value)} vazio="Todas" opcoes={ctx.cadastros.locadoras.map((l) => ({ valor: l.id, rotulo: l.nome }))} />
          <Selecao rotulo="Oficina" value={oficina} onChange={(e) => setOficina(e.target.value)} vazio="Todas" opcoes={ctx.cadastros.oficinas.map((l) => ({ valor: l.id, rotulo: l.nome })).sort((a, b) => a.rotulo.localeCompare(b.rotulo))} />
          <Campo rotulo="De" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
          <Campo rotulo="Até" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </div>
        <label className="mt-2 inline-flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={semReserva} onChange={(e) => setSemReserva(e.target.checked)} />
          Só OS abertas sem veículo reserva
        </label>
        </Filtros>

        {visao === 'kanban' ? (
          <Quadro ordens={filtradas} comReserva={comReserva} aoMover={(numero, para) => setMover({ numero, para })} />
        ) : (
          <Tabela
            legenda="Ordens de serviço"
            linhas={filtradas}
            chave={(o) => o.registro.dados.numero}
            aoClicar={(o) => navegar(`/manutencoes/${o.registro.dados.numero}`)}
            ordemInicial={{ coluna: 'entrada', direcao: 'desc' }}
            vazio={<Vazio titulo="Nenhuma OS encontrada" icone={<Wrench className="size-8" />} />}
            colunas={[
              { id: 'n', titulo: 'OS', valor: (o) => o.registro.dados.numero, render: (o) => <span className="font-mono">{o.registro.dados.numero}</span>, noCartao: true },
              { id: 'placa', titulo: 'Placa', valor: (o) => o.registro.dados.veiculo_placa, render: (o) => <PlacaChip placa={o.registro.dados.veiculo_placa} />, noCartao: true },
              { id: 'tipo', titulo: 'Tipo', valor: (o) => NOMES_TIPO_OS[o.registro.dados.tipo] },
              { quebrar: true, id: 'desc', titulo: 'Descrição', valor: (o) => o.registro.dados.descricao, render: (o) => <span className="line-clamp-2 max-w-sm">{o.registro.dados.descricao}</span> },
              { id: 'oficina', titulo: 'Oficina', valor: (o) => ctx.nome('oficinas', o.registro.dados.oficina_id) },
              { id: 'entrada', titulo: 'Entrada', valor: (o) => o.registro.dados.data_entrada ?? o.registro.dados.data_agendada, render: (o) => formatarData(o.registro.dados.data_entrada ?? o.registro.dados.data_agendada), noCartao: true },
              { id: 'horas', titulo: 'Tempo', valor: (o) => o.horas, render: (o) => formatarHoras(o.horas), alinhar: 'direita' },
              { id: 'status', titulo: 'Status', valor: (o) => o.registro.dados.status, render: (o) => <BadgeOS status={o.registro.dados.status} />, noCartao: true },
              { id: 'sla', titulo: 'SLA', valor: (o) => o.sla, render: (o) => <BadgeSla sla={o.sla} />, noCartao: true },
              { id: 'custo', titulo: 'Custo', valor: (o) => o.registro.dados.custo_reembolsavel_centavos, render: (o) => formatarCentavos(o.registro.dados.custo_reembolsavel_centavos), alinhar: 'direita' },
            ]}
          />
        )}
      </Cartao>
      <GavetaNovaOS aberto={novaAberta} placaInicial={params.get('placa')} aoFechar={fecharNova} aoCriar={(n) => navegar(`/manutencoes/${n}`)} />
      {mover && <ModalStatusOS numero={mover.numero} novoStatus={mover.para} aoFechar={() => setMover(null)} />}
    </Pagina>
  )
}

function Quadro({ ordens, comReserva, aoMover }: { ordens: OSDerivada[]; comReserva: Set<string>; aoMover: (numero: string, para: StatusOS) => void }) {
  const permissoes = usePermissoes()
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [sobre, setSobre] = useState<StatusOS | null>(null)
  const porColuna = (s: StatusOS) =>
    ordens
      .filter((o) => o.registro.dados.status === s)
      .sort((a, b) => (b.horas ?? 0) - (a.horas ?? 0))
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {COLUNAS_KANBAN.map((s) => {
        const lista = porColuna(s)
        return (
          <section
            key={s}
            aria-label={`${NOMES_STATUS_OS[s]}: ${lista.length}`}
            onDragOver={(e) => {
              if (!arrastando) return
              e.preventDefault()
              setSobre(s)
            }}
            onDragLeave={() => setSobre(null)}
            onDrop={(e) => {
              e.preventDefault()
              const numero = e.dataTransfer.getData('text/plain')
              const origem = ordens.find((o) => o.registro.dados.numero === numero)?.registro.dados.status
              setSobre(null)
              setArrastando(null)
              if (numero && origem && PROXIMOS_STATUS[origem].includes(s)) aoMover(numero, s)
            }}
            className={cx('flex min-h-40 flex-col rounded-cartao bg-superficie-2 p-2 transition-colors', sobre === s && 'ring-2 ring-primaria')}
          >
            <h3 className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">
              {NOMES_STATUS_OS[s]}
              <span className="num rounded-full bg-superficie px-2 text-xs">{lista.length}</span>
            </h3>
            <ul className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto">
              {lista.length === 0 && <li className="px-2 py-6 text-center text-xs text-texto-2">Nada aqui</li>}
              {lista.slice(0, 100).map((o) => (
                <CartaoOS key={o.registro.dados.numero} o={o} temReserva={comReserva.has(o.registro.dados.numero)} podeMover={permissoes.editarOS(o.registro.dados.fiscal_usuario_id)} aoMover={aoMover} aoArrastar={setArrastando} />
              ))}
              {lista.length > 100 && <li className="px-2 py-2 text-center text-xs text-texto-2">+{lista.length - 100} — use a tabela ou filtros</li>}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function CartaoOS({ o, temReserva, podeMover, aoMover, aoArrastar }: { o: OSDerivada; temReserva: boolean; podeMover: boolean; aoMover: (n: string, s: StatusOS) => void; aoArrastar: (n: string | null) => void }) {
  const { ctx } = useDerivados()
  const navegar = useNavigate()
  const [menu, setMenu] = useState(false)
  const d = o.registro.dados
  const proximos = PROXIMOS_STATUS[d.status]
  const corBorda = o.sla === 'vencido' ? 'border-l-[var(--danger-fg)]' : o.sla === 'atencao' ? 'border-l-[var(--warning-fg)]' : o.sla === 'no_prazo' ? 'border-l-[var(--success-fg)]' : 'border-l-borda'
  return (
    <li
      draggable={podeMover && proximos.length > 0}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', d.numero)
        aoArrastar(d.numero)
      }}
      onDragEnd={() => aoArrastar(null)}
      className={cx('relative rounded-campo border border-l-4 border-borda bg-superficie p-3 shadow-sm', corBorda)}
    >
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={() => navegar(`/manutencoes/${d.numero}`)} className="text-left">
          <span className="font-mono text-xs text-texto-2">{d.numero}</span>
          <span className="mt-1 block">
            <PlacaChip placa={d.veiculo_placa} link={false} />
            <span className="ml-2 text-xs text-texto-2">{ctx.nome('modelos', ctx.veiculos.find((v) => v.dados.placa === d.veiculo_placa)?.dados.modelo_id)}</span>
          </span>
        </button>
        {podeMover && proximos.length > 0 && (
          <div className="relative">
            <button type="button" aria-label={`Mover ${d.numero} para`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="rounded p-1 hover:bg-superficie-2">
              <MoreHorizontal className="size-4" aria-hidden />
            </button>
            {menu && (
              <ul role="menu" className="absolute right-0 z-10 mt-1 w-44 rounded-campo border border-borda bg-superficie py-1 shadow-lg" onMouseLeave={() => setMenu(false)}>
                <li className="px-3 py-1 text-[11px] uppercase text-texto-2">Mover para</li>
                {proximos.map((p) => (
                  <li key={p}>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setMenu(false)
                        aoMover(d.numero, p)
                      }}
                      className="w-full px-3 py-1.5 text-left text-sm hover:bg-superficie-2"
                    >
                      {NOMES_STATUS_OS[p]}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <p className="mt-2 line-clamp-2 text-sm">{d.descricao}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-texto-2">
        <span>{ctx.nome('oficinas', d.oficina_id)}</span>
        {o.sla !== 'sem_sla' && (
          <>
            <BadgeSla sla={o.sla} />
            <span className="num">{formatarHoras(o.horas)}</span>
          </>
        )}
        {d.status === 'agendada' && <span>Agendada {formatarData(d.data_agendada)}</span>}
        {temReserva && (
          <span className="inline-flex items-center gap-1 text-info" title="Com veículo reserva">
            <KeySquare className="size-3" aria-hidden /> reserva
          </span>
        )}
        <span className="ml-auto">{ctx.nomeUsuario(d.fiscal_usuario_id)}</span>
      </div>
    </li>
  )
}
