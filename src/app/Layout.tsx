import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  Car,
  ClipboardList,
  Database,
  FileSpreadsheet,
  Gauge,
  KeySquare,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Truck,
  UserRound,
  Wrench,
  X,
  BarChart3,
  CalendarClock,
} from 'lucide-react'
import { useSessao } from '../estado/sessao'
import { useAlertas, usePermissoes } from '../estado/derivados'
import { LogoSistema } from '../componentes/dominio'
import { cx } from '../componentes/ui'
import { avisar } from '../estado/notificacoes'
import { mensagemDeErro } from '../lib/dados/base'
import { NOMES_PERFIL } from '../lib/esquemas'
import { tempoRelativo } from '../lib/regras/formatos'
import { useTema } from './tema'

const NAVEGACAO = [
  { para: '/', rotulo: 'Painel', icone: LayoutDashboard, fim: true },
  { para: '/veiculos', rotulo: 'Veículos', icone: Car },
  { para: '/manutencoes', rotulo: 'Manutenções', icone: Wrench },
  { para: '/reservas', rotulo: 'Reservas', icone: KeySquare },
  { para: '/preventivas', rotulo: 'Preventivas', icone: CalendarClock },
  { para: '/contratos', rotulo: 'Contratos', icone: ClipboardList },
  { para: '/telemetria', rotulo: 'Telemetria / KM', icone: Gauge },
  { para: '/relatorios', rotulo: 'Relatórios', icone: BarChart3 },
  { para: '/cadastros', rotulo: 'Cadastros', icone: Database },
]

export function Layout() {
  const [menuAberto, setMenuAberto] = useState(false)
  const local = useLocation()
  useEffect(() => setMenuAberto(false), [local.pathname])
  const modo = useSessao((s) => s.modo)
  const somenteLeitura = useSessao((s) => s.base?.somenteLeitura ?? false)
  useAtualizacaoAutomatica()
  useAtalhos()

  return (
    <div className="flex min-h-full">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-superficie focus:p-2">
        Pular para o conteúdo
      </a>
      <BarraLateral aberta={menuAberto} aoFechar={() => setMenuAberto(false)} />
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        {modo === 'demonstracao' && (
          <div className="bg-[#FBBF24] px-4 py-1 text-center text-xs font-semibold text-[#141925]" role="status">
            DEMONSTRAÇÃO — dados fictícios guardados só neste navegador
          </div>
        )}
        {modo !== 'demonstracao' && somenteLeitura && (
          <div className="bg-info-fundo px-4 py-1 text-center text-xs font-semibold text-info" role="status">
            MODO CONSULTA — somente leitura, nada pode ser alterado
          </div>
        )}
        <Cabecalho aoAbrirMenu={() => setMenuAberto(true)} />
        <main id="conteudo" className="flex-1" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function BarraLateral({ aberta, aoFechar }: { aberta: boolean; aoFechar: () => void }) {
  const permissoes = usePermissoes()
  const itens = [
    ...NAVEGACAO,
    ...(permissoes.configuracoes ? [{ para: '/importacao', rotulo: 'Importar planilha', icone: FileSpreadsheet }] : []),
    { para: '/configuracoes', rotulo: 'Configurações', icone: Settings },
  ]
  return (
    <>
      {aberta && <div className="fixed inset-0 z-30 bg-[#0f1a33]/50 lg:hidden" onClick={aoFechar} aria-hidden />}
      <nav
        aria-label="Menu principal"
        className={cx(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-lateral text-lateral-texto transition-transform duration-200 lg:translate-x-0',
          aberta ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center gap-2 px-4">
          <LogoSistema className="size-8" />
          <div className="leading-tight">
            <p className="text-sm font-semibold">Gestão de Frota</p>
            <p className="text-[11px] text-lateral-2">Implantação FICO</p>
          </div>
          <button type="button" onClick={aoFechar} className="ml-auto rounded p-2 lg:hidden" aria-label="Fechar menu">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
          {itens.map(({ para, rotulo, icone: Icone, ...r }) => (
            <li key={para}>
              <NavLink
                to={para}
                end={'fim' in r}
                className={({ isActive }) =>
                  cx(
                    'relative flex min-h-11 items-center gap-3 rounded-campo px-3 text-sm transition-colors',
                    isActive ? 'bg-lateral-ativa font-medium text-white' : 'text-lateral-2 hover:bg-white/5 hover:text-white',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-[#D93A2B]" aria-hidden />}
                    <Icone className="size-[18px]" aria-hidden />
                    {rotulo}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="border-t border-white/10 p-3 text-[11px] text-lateral-2">
          Dados na sua pasta corporativa. Nada é enviado à internet.
        </div>
      </nav>
    </>
  )
}

function Cabecalho({ aoAbrirMenu }: { aoAbrirMenu: () => void }) {
  const { tema, alternar } = useTema()
  const alertas = useAlertas()
  const criticos = alertas.filter((a) => a.nivel === 'critico').length
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--fico-blue-100)] bg-superficie dark:border-borda">
      <div className="h-[3px] bg-[#D93A2B]" aria-hidden />
      <div className="flex h-14 items-center gap-2 px-3 md:px-6">
        <button type="button" onClick={aoAbrirMenu} className="rounded p-2 lg:hidden" aria-label="Abrir menu">
          <Menu className="size-5" aria-hidden />
        </button>
        <Link to="/" className="hidden items-center gap-3 sm:flex" aria-label="Ir para o painel">
          <img src={`${import.meta.env.BASE_URL}logo-fico.png`} alt="Implantação FICO — Ferrovia de Integração Centro-Oeste" className="h-8 w-auto dark:rounded dark:bg-white dark:px-1" />
        </Link>
        <BuscaGlobal />
        <IndicadorPasta />
        <Link to="/alertas" className="relative rounded-campo p-2 hover:bg-superficie-2" aria-label={`Alertas: ${alertas.length}, ${criticos} críticos`}>
          <Bell className="size-5" aria-hidden />
          {alertas.length > 0 && (
            <span className={cx('num absolute -right-0.5 -top-0.5 min-w-5 rounded-full px-1 text-center text-[11px] font-semibold text-white', criticos > 0 ? 'bg-[var(--danger-fg)] dark:text-[#0f1a33]' : 'bg-primaria dark:text-[#0f1a33]')}>
              {alertas.length > 99 ? '99+' : alertas.length}
            </span>
          )}
        </Link>
        <button type="button" onClick={alternar} className="rounded-campo p-2 hover:bg-superficie-2" aria-label={tema === 'escuro' ? 'Usar tema claro' : 'Usar tema escuro'}>
          {tema === 'escuro' ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
        </button>
        <MenuUsuario />
      </div>
    </header>
  )
}

function BuscaGlobal() {
  const base = useSessao((s) => s.base)
  const versao = useSessao((s) => s.versao)
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const focar = () => ref.current?.focus()
    window.addEventListener('frota:buscar', focar)
    return () => window.removeEventListener('frota:buscar', focar)
  }, [])
  const resultados = useMemo(() => {
    const t = texto.trim().toUpperCase().replace(/[\s-]/g, '')
    if (!base || t.length < 2) return []
    const pessoas = new Map(base.cadastros.pessoas.itens.map((p) => [p.id, p.nome]))
    const lista: { rotulo: string; detalhe: string; link: string }[] = []
    for (const v of base.veiculos.values()) {
      const resp = pessoas.get(v.dados.responsavel_direto_id ?? '') ?? ''
      if (v.dados.placa.includes(t) || resp.toUpperCase().includes(texto.trim().toUpperCase())) lista.push({ rotulo: v.dados.placa, detalhe: resp || 'Veículo', link: `/veiculos/${v.dados.placa}` })
      if (lista.length >= 8) break
    }
    for (const o of base.ordens.values()) {
      if (lista.length >= 12) break
      if (o.dados.numero.replace('-', '').includes(t)) lista.push({ rotulo: o.dados.numero, detalhe: `${o.dados.veiculo_placa} · ${o.dados.descricao.slice(0, 40)}`, link: `/manutencoes/${o.dados.numero}` })
    }
    return lista
    // versao: recalcula quando os dados mudam
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, texto, versao])
  return (
    <div className="relative ml-auto w-full max-w-xs sm:ml-4">
      <label htmlFor="busca-global" className="sr-only">
        Buscar placa, OS ou responsável
      </label>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-texto-2" aria-hidden />
      <input
        ref={ref}
        id="busca-global"
        type="search"
        placeholder="Buscar placa, OS…  ( / )"
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value)
          setAberto(true)
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && resultados[0]) {
            navegar(resultados[0].link)
            setTexto('')
            ref.current?.blur()
          }
        }}
        className="h-9 w-full rounded-campo border border-borda bg-fundo pl-8 pr-3 text-sm focus:border-primaria focus:outline-none"
      />
      {aberto && resultados.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-campo border border-borda bg-superficie py-1 shadow-lg">
          {resultados.map((r) => (
            <li key={r.link}>
              <Link
                to={r.link}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setTexto('')
                  setAberto(false)
                }}
                className="block px-3 py-2 text-sm hover:bg-superficie-2"
              >
                <span className="font-mono font-medium">{r.rotulo}</span>
                <span className="ml-2 text-xs text-texto-2">{r.detalhe}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function IndicadorPasta() {
  const nome = useSessao((s) => s.nomePasta)
  const base = useSessao((s) => s.base)
  const [verificando, setVerificando] = useState(false)
  const ultima = useUltimaSincronizacao()
  const problemas = base?.problemas.length ?? 0
  const cor = base?.somenteLeitura ? 'bg-[#F59E0B]' : problemas > 0 ? 'bg-[#F59E0B]' : 'bg-[#16A34A]'
  return (
    <button
      type="button"
      className="hidden items-center gap-2 rounded-campo px-2 py-1 text-xs text-texto-2 hover:bg-superficie-2 md:flex"
      title="Verificar alterações de outros usuários agora"
      onClick={async () => {
        if (!base) return
        setVerificando(true)
        try {
          const n = await base.verificarNovidades()
          avisar.info(n > 0 ? `${n} alteração(ões) de outros usuários carregada(s)` : 'Nenhuma alteração nova')
        } catch (e) {
          avisar.erro(mensagemDeErro(e))
        } finally {
          setVerificando(false)
        }
      }}
    >
      <span className={cx('size-2 rounded-full', cor)} aria-hidden />
      <span className="max-w-32 truncate font-medium text-texto">{nome}</span>
      {verificando ? <RefreshCw className="size-3 animate-spin" aria-hidden /> : <span>{ultima ? tempoRelativo(ultima) : ''}</span>}
    </button>
  )
}

let ultimaSinc: string | null = null
function useUltimaSincronizacao() {
  useSessao((s) => s.versao)
  return ultimaSinc
}

/** A cada 60 s com a aba visível e ao voltar o foco, busca alterações de outros usuários. */
function useAtualizacaoAutomatica() {
  const base = useSessao((s) => s.base)
  useEffect(() => {
    if (!base) return
    let ativo = true
    const verificar = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const n = await base.verificarNovidades()
        ultimaSinc = new Date().toISOString()
        if (ativo && n > 0) avisar.info(`${n} alteração(ões) de outros usuários carregada(s)`)
      } catch (e) {
        console.error('Falha ao verificar novidades', e)
      }
    }
    ultimaSinc = new Date().toISOString()
    const t = setInterval(verificar, 60_000)
    document.addEventListener('visibilitychange', verificar)
    window.addEventListener('focus', verificar)
    const antesDeSair = () => void base.finalizarPendentes()
    window.addEventListener('pagehide', antesDeSair)
    return () => {
      ativo = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', verificar)
      window.removeEventListener('focus', verificar)
      window.removeEventListener('pagehide', antesDeSair)
    }
  }, [base])
}

function useAtalhos() {
  const navegar = useNavigate()
  useEffect(() => {
    let prefixoG = false
    const teclar = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (alvo.closest('input, textarea, select, [contenteditable], dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        window.dispatchEvent(new Event('frota:buscar'))
      } else if (e.key === 'n' || e.key === 'N') {
        navegar('/manutencoes?nova=1')
      } else if (prefixoG && (e.key === 'd' || e.key === 'D')) {
        navegar('/')
      }
      prefixoG = e.key === 'g' || e.key === 'G'
    }
    window.addEventListener('keydown', teclar)
    return () => window.removeEventListener('keydown', teclar)
  }, [navegar])
}

function MenuUsuario() {
  const usuario = useSessao((s) => s.usuario)
  const trocar = useSessao((s) => s.trocarUsuario)
  const sair = useSessao((s) => s.sairDaPasta)
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAberto(false)
    }
    document.addEventListener('mousedown', fechar)
    return () => document.removeEventListener('mousedown', fechar)
  }, [])
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-campo p-1.5 hover:bg-superficie-2"
      >
        <span className="grid size-8 place-items-center rounded-full bg-primaria-suave text-primaria">
          <UserRound className="size-4" aria-hidden />
        </span>
        <span className="hidden text-left leading-tight xl:block">
          <span className="block text-sm font-medium">{usuario?.nome}</span>
          <span className="block text-[11px] text-texto-2">{usuario ? NOMES_PERFIL[usuario.perfil] : ''}</span>
        </span>
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 mt-1 w-56 rounded-campo border border-borda bg-superficie py-1 shadow-lg">
          <p className="px-3 py-2 text-xs text-texto-2">
            {usuario?.nome} · {usuario ? NOMES_PERFIL[usuario.perfil] : ''}
          </p>
          <button role="menuitem" type="button" onClick={trocar} className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-superficie-2">
            <Truck className="size-4" aria-hidden /> Trocar de usuário
          </button>
          <button role="menuitem" type="button" onClick={() => void sair()} className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-superficie-2">
            <LogOut className="size-4" aria-hidden /> Desconectar pasta
          </button>
        </div>
      )}
    </div>
  )
}
