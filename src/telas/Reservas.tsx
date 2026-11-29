import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { KeySquare } from 'lucide-react'
import { Aviso, Cartao, Pagina, Selecao, Vazio } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { BadgeReserva, BotaoExportar, PlacaChip } from '../componentes/dominio'
import { useDerivados } from '../estado/derivados'
import { derivarOS } from '../lib/calculos'
import { NOMES_STATUS_RESERVA, STATUS_RESERVA } from '../lib/esquemas'
import { formatarDataHora, formatarHoras } from '../lib/regras/formatos'

export default function Reservas() {
  const { ctx } = useDerivados()
  const [status, setStatus] = useState('ativa')
  const reservas = useMemo(() => ctx.reservas.filter((r) => !status || r.dados.status === status), [ctx.reservas, status])
  const osPorNumero = useMemo(() => new Map(ctx.ordens.map((o) => [o.dados.numero, o])), [ctx.ordens])
  const semReserva = useMemo(() => {
    const comReserva = new Set(ctx.reservas.filter((r) => r.dados.status === 'ativa' || r.dados.status === 'aguardando').map((r) => r.dados.os_numero))
    return ctx.ordens
      .map((o) => derivarOS(o, ctx))
      .filter((o) => o.aberta && !comReserva.has(o.registro.dados.numero) && (o.horas ?? 0) > ctx.config.reserva_horas_sem_reserva_alerta)
      .sort((a, b) => (b.horas ?? 0) - (a.horas ?? 0))
  }, [ctx])

  return (
    <Pagina
      titulo="Reservas"
      subtitulo="Veículos reserva entregues enquanto o titular está na oficina"
      acoes={
        <BotaoExportar
          nome="reservas"
          titulo="Reservas"
          planilhas={() => [
            {
              nome: 'Reservas',
              cabecalho: ['Reserva', 'OS', 'Veículo em manutenção', 'Veículo reserva', 'Externa', 'Modelo', 'Status', 'Entrega', 'Devolução'],
              linhas: reservas.map((r) => [r.dados.numero, r.dados.os_numero, osPorNumero.get(r.dados.os_numero)?.dados.veiculo_placa ?? '', r.dados.veiculo_reserva_placa, r.dados.placa_externa, r.dados.modelo, NOMES_STATUS_RESERVA[r.dados.status], formatarDataHora(r.dados.data_entrega), formatarDataHora(r.dados.data_devolucao)]),
            },
          ]}
        />
      }
    >
      {semReserva.length > 0 && (
        <div className="mb-4">
          <Aviso tom="alerta">
            <strong>{semReserva.length} OS aberta(s) sem reserva há mais de {ctx.config.reserva_horas_sem_reserva_alerta}h:</strong>{' '}
            {semReserva.slice(0, 8).map((o, i) => (
              <span key={o.registro.dados.numero}>
                {i > 0 && ', '}
                <Link className="font-mono underline" to={`/manutencoes/${o.registro.dados.numero}`}>
                  {o.registro.dados.veiculo_placa}
                </Link>{' '}
                ({formatarHoras(o.horas)})
              </span>
            ))}
            . Para vincular, abra a OS e use “Vincular reserva”.
          </Aviso>
        </div>
      )}
      <Cartao>
        <div className="mb-4 max-w-xs">
          <Selecao rotulo="Status" value={status} onChange={(e) => setStatus(e.target.value)} vazio="Todos" opcoes={STATUS_RESERVA.map((s) => ({ valor: s, rotulo: NOMES_STATUS_RESERVA[s] }))} />
        </div>
        <Tabela
          legenda="Reservas"
          linhas={reservas}
          chave={(r) => r.dados.numero}
          ordemInicial={{ coluna: 'entrega', direcao: 'desc' }}
          vazio={<Vazio titulo="Nenhuma reserva neste filtro" icone={<KeySquare className="size-8" />} />}
          colunas={[
            { id: 'n', titulo: 'Reserva', valor: (r) => r.dados.numero, render: (r) => <span className="font-mono">{r.dados.numero}</span>, noCartao: true },
            { id: 'os', titulo: 'OS', valor: (r) => r.dados.os_numero, render: (r) => <Link className="font-mono text-primaria hover:underline" to={`/manutencoes/${r.dados.os_numero}`}>{r.dados.os_numero}</Link>, noCartao: true },
            { id: 'titular', titulo: 'Em manutenção', valor: (r) => osPorNumero.get(r.dados.os_numero)?.dados.veiculo_placa ?? null, render: (r) => { const p = osPorNumero.get(r.dados.os_numero)?.dados.veiculo_placa; return p ? <PlacaChip placa={p} /> : '—' } },
            { id: 'reserva', titulo: 'Veículo reserva', valor: (r) => r.dados.veiculo_reserva_placa ?? r.dados.placa_externa, render: (r) => (r.dados.veiculo_reserva_placa ? <PlacaChip placa={r.dados.veiculo_reserva_placa} /> : r.dados.placa_externa ? <span><PlacaChip placa={r.dados.placa_externa} link={false} /> <span className="text-xs text-texto-2">externa</span></span> : '—'), noCartao: true },
            { id: 'modelo', titulo: 'Modelo', valor: (r) => r.dados.modelo || null },
            { id: 'status', titulo: 'Status', valor: (r) => r.dados.status, render: (r) => <BadgeReserva status={r.dados.status} />, noCartao: true },
            { id: 'entrega', titulo: 'Entrega', valor: (r) => r.dados.data_entrega, render: (r) => formatarDataHora(r.dados.data_entrega) },
            { id: 'dev', titulo: 'Devolução', valor: (r) => r.dados.data_devolucao, render: (r) => formatarDataHora(r.dados.data_devolucao) },
          ]}
        />
      </Cartao>
    </Pagina>
  )
}
