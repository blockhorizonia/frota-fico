import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import { Botao, Cartao, Pagina, Selecao, Vazio } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { BadgePreventiva, BotaoExportar, PlacaChip } from '../componentes/dominio'
import { useDerivados, usePermissoes } from '../estado/derivados'
import { formatarData, formatarKm } from '../lib/regras/formatos'
import type { StatusPreventiva } from '../lib/regras/preventiva'

const PESO: Record<StatusPreventiva, number> = { vencida: 0, atencao: 1, no_prazo: 2, sem_referencia: 3 }
const NOMES: Record<StatusPreventiva, string> = { vencida: 'Vencida', atencao: 'Atenção', no_prazo: 'No prazo', sem_referencia: 'Sem referência' }

export default function Preventivas() {
  const { ctx, veiculos } = useDerivados()
  const permissoes = usePermissoes()
  const navegar = useNavigate()
  const [status, setStatus] = useState('')
  const lista = useMemo(
    () =>
      veiculos
        .filter((d) => d.registro.dados.status !== 'desmobilizado' && (!status || d.preventiva.status === status))
        .sort((a, b) => PESO[a.preventiva.status] - PESO[b.preventiva.status] || (a.preventiva.kmFaltando ?? 1e9) - (b.preventiva.kmFaltando ?? 1e9)),
    [veiculos, status],
  )
  return (
    <Pagina
      titulo="Preventivas"
      subtitulo={`Intervalo padrão de 10.000 km (Renegade 12.000), alerta ${formatarKm(ctx.config.preventiva_margem_atencao_km)} antes`}
      acoes={
        <BotaoExportar
          nome="preventivas"
          titulo="Preventivas por KM"
          planilhas={() => [
            {
              nome: 'Preventivas',
              cabecalho: ['Placa', 'Modelo', 'Status', 'KM atual', 'KM últ. preventiva', 'Intervalo', 'KM desde', 'Faltam (km)', 'Previsão', 'Fiscal'],
              linhas: lista.map((d) => [d.registro.dados.placa, ctx.nome('modelos', d.registro.dados.modelo_id), NOMES[d.preventiva.status], d.kmAtual, d.registro.dados.km_ultima_preventiva, d.preventiva.intervalo, d.preventiva.kmDesde, d.preventiva.kmFaltando, formatarData(d.previsaoPreventiva), ctx.nomeUsuario(d.registro.dados.fiscal_usuario_id)]),
            },
          ]}
        />
      }
    >
      <Cartao>
        <div className="mb-4 max-w-xs">
          <Selecao rotulo="Situação" value={status} onChange={(e) => setStatus(e.target.value)} vazio="Todas" opcoes={(Object.keys(NOMES) as StatusPreventiva[]).map((s) => ({ valor: s, rotulo: NOMES[s] }))} />
        </div>
        <Tabela
          legenda="Situação das preventivas"
          linhas={lista}
          chave={(d) => d.registro.dados.placa}
          aoClicar={(d) => navegar(`/veiculos/${d.registro.dados.placa}`)}
          vazio={<Vazio titulo="Nenhum veículo neste filtro" icone={<CalendarClock className="size-8" />} />}
          colunas={[
            { id: 'placa', titulo: 'Placa', valor: (d) => d.registro.dados.placa, render: (d) => <PlacaChip placa={d.registro.dados.placa} />, noCartao: true },
            { id: 'modelo', titulo: 'Modelo', valor: (d) => ctx.nome('modelos', d.registro.dados.modelo_id) },
            { id: 'status', titulo: 'Situação', valor: (d) => PESO[d.preventiva.status], render: (d) => <BadgePreventiva status={d.preventiva.status} />, noCartao: true },
            { id: 'km', titulo: 'KM atual', valor: (d) => d.kmAtual, render: (d) => formatarKm(d.kmAtual), alinhar: 'direita' },
            { id: 'ultima', titulo: 'Última preventiva', valor: (d) => d.registro.dados.km_ultima_preventiva, render: (d) => formatarKm(d.registro.dados.km_ultima_preventiva), alinhar: 'direita' },
            { id: 'faltam', titulo: 'Faltam', valor: (d) => d.preventiva.kmFaltando, render: (d) => (d.preventiva.kmFaltando === null ? '—' : d.preventiva.kmFaltando < 0 ? <span className="font-semibold text-perigo">passou {formatarKm(-d.preventiva.kmFaltando)}</span> : formatarKm(d.preventiva.kmFaltando)), alinhar: 'direita', noCartao: true },
            { id: 'prev', titulo: 'Previsão', valor: (d) => d.previsaoPreventiva?.getTime() ?? null, render: (d) => (d.previsaoPreventiva ? formatarData(d.previsaoPreventiva) : <span className="text-texto-2">sem previsão</span>), noCartao: true },
            {
              id: 'acao',
              titulo: '',
              valor: () => null,
              render: (d) =>
                permissoes.editarOS(d.registro.dados.fiscal_usuario_id) && (d.preventiva.status === 'vencida' || d.preventiva.status === 'atencao') && !d.osAberta ? (
                  <Botao
                    tamanho="sm"
                    onClick={(e) => {
                      e.stopPropagation()
                      navegar(`/manutencoes?nova=1&placa=${d.registro.dados.placa}`)
                    }}
                  >
                    Agendar
                  </Botao>
                ) : null,
            },
          ]}
        />
      </Cartao>
    </Pagina>
  )
}
