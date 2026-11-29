import { lazy, Suspense, Component, type ReactNode } from 'react'
import { createHashRouter, RouterProvider, useRouteError } from 'react-router-dom'
import { useSessao } from '../estado/sessao'
import { Layout } from './Layout'
import { TelaConectar, TelaQuemEVoce } from '../telas/Conectar'
import { Avisos, CaixaErro, Esqueleto } from '../componentes/ui'
import { mensagemDeErro } from '../lib/dados/base'

const Painel = lazy(() => import('../telas/Painel'))
const Veiculos = lazy(() => import('../telas/Veiculos'))
const VeiculoDetalhe = lazy(() => import('../telas/VeiculoDetalhe'))
const Manutencoes = lazy(() => import('../telas/Manutencoes'))
const OSDetalhe = lazy(() => import('../telas/OSDetalhe'))
const Reservas = lazy(() => import('../telas/Reservas'))
const Preventivas = lazy(() => import('../telas/Preventivas'))
const Contratos = lazy(() => import('../telas/Contratos'))
const Telemetria = lazy(() => import('../telas/Telemetria'))
const Relatorios = lazy(() => import('../telas/Relatorios'))
const Cadastros = lazy(() => import('../telas/Cadastros'))
const Configuracoes = lazy(() => import('../telas/Configuracoes'))
const Importacao = lazy(() => import('../telas/Importacao'))
const Alertas = lazy(() => import('../telas/Alertas'))

function Carregando() {
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 md:px-8">
      <Esqueleto linhas={6} />
    </div>
  )
}

function ErroDeRota() {
  const erro = useRouteError()
  return (
    <div className="mx-auto max-w-3xl p-8">
      <CaixaErro texto={`Algo deu errado nesta tela: ${mensagemDeErro(erro)}`} aoTentar={() => window.location.reload()} />
    </div>
  )
}

const envolver = (no: ReactNode) => <Suspense fallback={<Carregando />}>{no}</Suspense>

const roteador = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <ErroDeRota />,
    children: [
      { index: true, element: envolver(<Painel />) },
      { path: 'veiculos', element: envolver(<Veiculos />) },
      { path: 'veiculos/:placa', element: envolver(<VeiculoDetalhe />) },
      { path: 'manutencoes', element: envolver(<Manutencoes />) },
      { path: 'manutencoes/:numero', element: envolver(<OSDetalhe />) },
      { path: 'reservas', element: envolver(<Reservas />) },
      { path: 'preventivas', element: envolver(<Preventivas />) },
      { path: 'contratos', element: envolver(<Contratos />) },
      { path: 'telemetria', element: envolver(<Telemetria />) },
      { path: 'relatorios', element: envolver(<Relatorios />) },
      { path: 'cadastros', element: envolver(<Cadastros />) },
      { path: 'configuracoes', element: envolver(<Configuracoes />) },
      { path: 'importacao', element: envolver(<Importacao />) },
      { path: 'alertas', element: envolver(<Alertas />) },
      { path: '*', element: <div className="p-8">Página não encontrada.</div> },
    ],
  },
])

class LimiteDeErro extends Component<{ children: ReactNode }, { erro: unknown }> {
  state = { erro: null as unknown }
  static getDerivedStateFromError(erro: unknown) {
    return { erro }
  }
  render() {
    if (this.state.erro)
      return (
        <div className="mx-auto max-w-3xl p-8">
          <CaixaErro texto={`Erro inesperado: ${mensagemDeErro(this.state.erro)}`} aoTentar={() => window.location.reload()} />
        </div>
      )
    return this.props.children
  }
}

export function App() {
  const base = useSessao((s) => s.base)
  const usuario = useSessao((s) => s.usuario)
  return (
    <LimiteDeErro>
      {!base ? <TelaConectar /> : !usuario ? <TelaQuemEVoce /> : <RouterProvider router={roteador} />}
      <Avisos />
    </LimiteDeErro>
  )
}
