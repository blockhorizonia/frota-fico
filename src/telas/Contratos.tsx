import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Cartao, Pagina, Selecao, BarraProgresso } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { BadgeTroca, BotaoExportar, PlacaChip } from '../componentes/dominio'
import { useDerivados } from '../estado/derivados'
import { formatarCentavos, formatarData, formatarNumero } from '../lib/regras/formatos'
import type { StatusTroca } from '../lib/regras/troca'

const NOMES: Record<StatusTroca, string> = { necessaria: 'Substituição necessária', proximo: 'Próximo da substituição', dentro: 'Dentro do prazo', sem_data: 'Sem data' }

export default function Contratos() {
  const { ctx, veiculos } = useDerivados()
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const [troca, setTroca] = useState(params.get('troca') ?? '')
  const ativos = useMemo(() => veiculos.filter((d) => d.registro.dados.status !== 'desmobilizado'), [veiculos])
  const lista = useMemo(() => ativos.filter((d) => !troca || d.troca === troca), [ativos, troca])
  const totais = useMemo(() => {
    const porLocadora = new Map<string, { n: number; valor: number }>()
    const porGerencia = new Map<string, { n: number; valor: number }>()
    for (const d of ativos) {
      const v = d.registro.dados
      for (const [mapa, chave] of [[porLocadora, ctx.nome('locadoras', v.locadora_id)], [porGerencia, ctx.nome('gerencias', v.gerencia_id)]] as const) {
        const t = mapa.get(chave) ?? { n: 0, valor: 0 }
        t.n += 1
        t.valor += v.valor_mensal_centavos ?? 0
        mapa.set(chave, t)
      }
    }
    return { porLocadora: [...porLocadora.entries()].sort((a, b) => b[1].valor - a[1].valor), porGerencia: [...porGerencia.entries()].sort((a, b) => b[1].valor - a[1].valor), total: ativos.reduce((s, d) => s + (d.registro.dados.valor_mensal_centavos ?? 0), 0) }
  }, [ativos, ctx])
  return (
    <Pagina
      titulo="Contratos e idade da frota"
      subtitulo={`Custo mensal total: ${formatarCentavos(totais.total)} · troca a partir de ${ctx.config.troca_dias_necessaria} dias`}
      acoes={
        <BotaoExportar
          nome="contratos"
          titulo="Contratos e idade da frota"
          planilhas={() => [
            { nome: 'Veículos', cabecalho: ['Placa', 'Locadora', 'Contrato', 'Valor mensal (R$)', 'Mobilização', 'Dias ativo', 'Situação'], linhas: lista.map((d) => [d.registro.dados.placa, ctx.nome('locadoras', d.registro.dados.locadora_id), d.registro.dados.contrato_locadora_numero, (d.registro.dados.valor_mensal_centavos ?? 0) / 100, formatarData(d.registro.dados.data_mobilizacao), d.diasAtivo, NOMES[d.troca]]) },
            { nome: 'Por locadora', cabecalho: ['Locadora', 'Veículos', 'Custo mensal (R$)'], linhas: totais.porLocadora.map(([n, t]) => [n, t.n, t.valor / 100]) },
            { nome: 'Por gerência', cabecalho: ['Gerência', 'Veículos', 'Custo mensal (R$)'], linhas: totais.porGerencia.map(([n, t]) => [n, t.n, t.valor / 100]) },
          ]}
        />
      }
    >
      <div className="mb-4 grid gap-4 md:grid-cols-2">
        {(['porLocadora', 'porGerencia'] as const).map((k) => (
          <Cartao key={k} titulo={k === 'porLocadora' ? 'Custo mensal por locadora' : 'Custo mensal por gerência'}>
            <table className="w-full text-sm">
              <tbody>
                {totais[k].map(([nome, t]) => (
                  <tr key={nome} className="border-b border-borda last:border-0">
                    <td className="py-1.5">{nome}</td>
                    <td className="num text-right text-texto-2">{t.n} veíc.</td>
                    <td className="num w-36 text-right font-medium">{formatarCentavos(t.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Cartao>
        ))}
      </div>
      <Cartao>
        <div className="mb-4 max-w-xs">
          <Selecao rotulo="Situação" value={troca} onChange={(e) => setTroca(e.target.value)} vazio="Todas" opcoes={(Object.keys(NOMES) as StatusTroca[]).map((s) => ({ valor: s, rotulo: NOMES[s] }))} />
        </div>
        <Tabela
          legenda="Idade dos contratos"
          linhas={lista}
          chave={(d) => d.registro.dados.placa}
          aoClicar={(d) => navegar(`/veiculos/${d.registro.dados.placa}`)}
          ordemInicial={{ coluna: 'dias', direcao: 'desc' }}
          colunas={[
            { id: 'placa', titulo: 'Placa', valor: (d) => d.registro.dados.placa, render: (d) => <PlacaChip placa={d.registro.dados.placa} />, noCartao: true },
            { id: 'locadora', titulo: 'Locadora', valor: (d) => ctx.nome('locadoras', d.registro.dados.locadora_id), noCartao: true },
            { id: 'contrato', titulo: 'Contrato', valor: (d) => d.registro.dados.contrato_locadora_numero },
            { id: 'valor', titulo: 'Valor mensal', valor: (d) => d.registro.dados.valor_mensal_centavos, render: (d) => formatarCentavos(d.registro.dados.valor_mensal_centavos), alinhar: 'direita' },
            { id: 'mob', titulo: 'Mobilização', valor: (d) => d.registro.dados.data_mobilizacao, render: (d) => formatarData(d.registro.dados.data_mobilizacao) },
            { id: 'dias', titulo: 'Dias ativo', valor: (d) => d.diasAtivo, render: (d) => formatarNumero(d.diasAtivo), alinhar: 'direita', noCartao: true },
            { id: 'barra', titulo: `Até ${ctx.config.troca_dias_necessaria} dias`, valor: (d) => d.diasAtivo, render: (d) => <div className="w-32"><BarraProgresso valor={Math.min(d.diasAtivo ?? 0, ctx.config.troca_dias_necessaria)} max={ctx.config.troca_dias_necessaria} rotulo="Idade do contrato" tom={d.troca === 'necessaria' ? 'perigo' : d.troca === 'proximo' ? 'alerta' : 'info'} /></div> },
            { id: 'troca', titulo: 'Situação', valor: (d) => d.troca, render: (d) => <BadgeTroca status={d.troca} />, noCartao: true },
          ]}
        />
      </Cartao>
    </Pagina>
  )
}
