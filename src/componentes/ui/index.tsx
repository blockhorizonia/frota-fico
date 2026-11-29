import { clsx } from 'clsx'
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { AlertTriangle, CheckCircle2, Info, Loader2, RefreshCw, X, XCircle } from 'lucide-react'
import { useAvisos } from '../../estado/notificacoes'

export { clsx as cx }

/* ------------------------------------------------------------------ botão */

type Variante = 'primario' | 'secundario' | 'fantasma' | 'perigo'

export const Botao = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; tamanho?: 'sm' | 'md'; carregando?: boolean; icone?: ReactNode }
>(function Botao({ variante = 'secundario', tamanho = 'md', carregando, icone, className, children, disabled, type = 'button', ...resto }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || carregando}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-campo font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap',
        tamanho === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm min-h-10',
        variante === 'primario' && 'bg-primaria text-sobre-primaria hover:bg-primaria-hover',
        variante === 'secundario' && 'border border-borda bg-superficie text-texto hover:bg-superficie-2',
        variante === 'fantasma' && 'text-texto-2 hover:bg-superficie-2 hover:text-texto',
        variante === 'perigo' && 'bg-[var(--danger-fg)] text-white hover:opacity-90 dark:text-[#0f1a33]',
        className,
      )}
      {...resto}
    >
      {carregando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icone}
      {children}
    </button>
  )
})

/* ------------------------------------------------------------------ campos */

interface PropsCampo {
  rotulo: string
  erro?: string | null
  ajuda?: string
  obrigatorio?: boolean
  className?: string
}

function Rotulo({ id, rotulo, obrigatorio }: { id: string; rotulo: string; obrigatorio?: boolean }) {
  return (
    <label htmlFor={id} className="mb-1 block text-[13px] font-medium text-texto">
      {rotulo}
      {obrigatorio && (
        <span className="text-perigo" aria-hidden>
          {' '}*
        </span>
      )}
    </label>
  )
}

function Rodape({ id, erro, ajuda }: { id: string; erro?: string | null; ajuda?: string }) {
  if (erro)
    return (
      <p id={`${id}-erro`} className="mt-1 text-xs text-perigo" role="alert">
        {erro}
      </p>
    )
  if (ajuda)
    return (
      <p id={`${id}-ajuda`} className="mt-1 text-xs text-texto-2">
        {ajuda}
      </p>
    )
  return null
}

const classeEntrada = (erro?: string | null) =>
  clsx(
    'w-full rounded-campo border bg-superficie px-3 text-sm text-texto placeholder:text-texto-2/70 transition-colors',
    'focus:border-primaria focus:outline-none focus:ring-2 focus:ring-primaria/25 disabled:bg-superficie-2 disabled:text-texto-2',
    erro ? 'border-[var(--danger-fg)]' : 'border-borda-forte',
  )

export const Campo = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & PropsCampo>(function Campo(
  { rotulo, erro, ajuda, obrigatorio, className, id: idProp, ...resto },
  ref,
) {
  const gerado = useId()
  const id = idProp ?? gerado
  return (
    <div className={className}>
      <Rotulo id={id} rotulo={rotulo} obrigatorio={obrigatorio} />
      <input
        ref={ref}
        id={id}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
        required={obrigatorio}
        className={clsx(classeEntrada(erro), 'h-10')}
        {...resto}
      />
      <Rodape id={id} erro={erro} ajuda={ajuda} />
    </div>
  )
})

export function AreaTexto({ rotulo, erro, ajuda, obrigatorio, className, id: idProp, ...resto }: TextareaHTMLAttributes<HTMLTextAreaElement> & PropsCampo) {
  const gerado = useId()
  const id = idProp ?? gerado
  return (
    <div className={className}>
      <Rotulo id={id} rotulo={rotulo} obrigatorio={obrigatorio} />
      <textarea
        id={id}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined}
        className={clsx(classeEntrada(erro), 'min-h-24 py-2')}
        {...resto}
      />
      <Rodape id={id} erro={erro} ajuda={ajuda} />
    </div>
  )
}

export interface Opcao {
  valor: string
  rotulo: string
}

export function Selecao({
  rotulo,
  erro,
  ajuda,
  obrigatorio,
  className,
  opcoes,
  vazio,
  id: idProp,
  ...resto
}: SelectHTMLAttributes<HTMLSelectElement> & PropsCampo & { opcoes: Opcao[]; vazio?: string }) {
  const gerado = useId()
  const id = idProp ?? gerado
  return (
    <div className={className}>
      <Rotulo id={id} rotulo={rotulo} obrigatorio={obrigatorio} />
      <select id={id} aria-invalid={erro ? true : undefined} className={clsx(classeEntrada(erro), 'h-10 pr-8')} {...resto}>
        {vazio !== undefined && <option value="">{vazio}</option>}
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
      <Rodape id={id} erro={erro} ajuda={ajuda} />
    </div>
  )
}

export function Caixa({ rotulo, className, ...resto }: InputHTMLAttributes<HTMLInputElement> & { rotulo: string }) {
  const id = useId()
  return (
    <div className={clsx('flex min-h-10 items-center gap-2', className)}>
      <input id={id} type="checkbox" className="size-4 accent-[var(--primary)]" {...resto} />
      <label htmlFor={id} className="text-sm">
        {rotulo}
      </label>
    </div>
  )
}

/* ------------------------------------------------------------------ combobox */

export function Combobox({
  rotulo,
  opcoes,
  valor,
  aoMudar,
  erro,
  obrigatorio,
  placeholder,
  className,
  desabilitado,
  descricao,
}: {
  rotulo: string
  opcoes: (Opcao & { detalhe?: string })[]
  valor: string | null
  aoMudar: (valor: string | null) => void
  erro?: string | null
  obrigatorio?: boolean
  placeholder?: string
  className?: string
  desabilitado?: boolean
  descricao?: string
}) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(0)
  const selecionada = opcoes.find((o) => o.valor === valor)
  const busca = texto.trim().toLowerCase()
  const filtradas = (busca ? opcoes.filter((o) => `${o.rotulo} ${o.detalhe ?? ''}`.toLowerCase().includes(busca)) : opcoes).slice(0, 50)

  const escolher = (o: Opcao | undefined) => {
    if (!o) return
    aoMudar(o.valor)
    setTexto('')
    setAberto(false)
  }
  return (
    <div className={clsx('relative', className)}>
      <Rotulo id={id} rotulo={rotulo} obrigatorio={obrigatorio} />
      <input
        id={id}
        role="combobox"
        aria-expanded={aberto}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={aberto && filtradas[ativo] ? `${id}-op-${ativo}` : undefined}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${id}-erro` : undefined}
        disabled={desabilitado}
        className={clsx(classeEntrada(erro), 'h-10')}
        placeholder={selecionada ? selecionada.rotulo : (placeholder ?? 'Digite para buscar')}
        value={aberto ? texto : (selecionada?.rotulo ?? '')}
        onFocus={() => {
          setAberto(true)
          setTexto('')
          setAtivo(0)
        }}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onChange={(e) => {
          setTexto(e.target.value)
          setAtivo(0)
          setAberto(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setAtivo((a) => Math.min(a + 1, filtradas.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setAtivo((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            escolher(filtradas[ativo])
          } else if (e.key === 'Escape') setAberto(false)
        }}
      />
      {descricao && !erro && <p className="mt-1 text-xs text-texto-2">{descricao}</p>}
      {erro && (
        <p id={`${id}-erro`} className="mt-1 text-xs text-perigo" role="alert">
          {erro}
        </p>
      )}
      {aberto && (
        <ul id={`${id}-lista`} role="listbox" className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-campo border border-borda bg-superficie py-1 shadow-lg">
          {filtradas.length === 0 && <li className="px-3 py-2 text-sm text-texto-2">Nada encontrado</li>}
          {filtradas.map((o, i) => (
            <li
              key={o.valor}
              id={`${id}-op-${i}`}
              role="option"
              aria-selected={o.valor === valor}
              className={clsx('cursor-pointer px-3 py-2 text-sm', i === ativo ? 'bg-primaria-suave' : 'hover:bg-superficie-2')}
              onMouseDown={(e) => {
                e.preventDefault()
                escolher(o)
              }}
            >
              <span className="font-medium">{o.rotulo}</span>
              {o.detalhe && <span className="ml-2 text-xs text-texto-2">{o.detalhe}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ badges */

export type Tom = 'ok' | 'alerta' | 'perigo' | 'info' | 'neutro'

export function Badge({ tom = 'neutro', icone, children, className }: { tom?: Tom; icone?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-campo px-2 py-0.5 text-xs font-medium',
        tom === 'ok' && 'bg-ok-fundo text-ok',
        tom === 'alerta' && 'bg-alerta-fundo text-alerta',
        tom === 'perigo' && 'bg-perigo-fundo text-perigo',
        tom === 'info' && 'bg-info-fundo text-info',
        tom === 'neutro' && 'bg-neutro-fundo text-neutro',
        className,
      )}
    >
      {icone}
      {children}
    </span>
  )
}

/* ------------------------------------------------------------------ cartões e estrutura */

export function Cartao({ titulo, acoes, children, className, id }: { titulo?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={clsx('rounded-cartao border border-borda bg-superficie shadow-sm', className)}>
      {(titulo || acoes) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-borda px-4 py-3">
          {titulo && <h2 className="text-[15px] font-semibold">{titulo}</h2>}
          {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Pagina({ titulo, subtitulo, acoes, children }: { titulo: string; subtitulo?: ReactNode; acoes?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${titulo} · Gestão de Frota FICO`
  }, [titulo])
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 md:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
          {subtitulo && <p className="mt-1 text-sm text-texto-2">{subtitulo}</p>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
      {children}
    </div>
  )
}

export function Vazio({ titulo, texto, acao, icone }: { titulo: string; texto?: string; acao?: ReactNode; icone?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      {icone && <div className="mb-1 text-texto-2">{icone}</div>}
      <p className="font-medium">{titulo}</p>
      {texto && <p className="max-w-md text-sm text-texto-2">{texto}</p>}
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  )
}

export function CaixaErro({ texto, aoTentar }: { texto: string; aoTentar?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-start gap-3 rounded-cartao border border-[var(--danger-fg)]/40 bg-perigo-fundo p-4 text-sm text-perigo">
      <XCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="flex-1">{texto}</p>
      {aoTentar && (
        <Botao tamanho="sm" onClick={aoTentar} icone={<RefreshCw className="size-4" aria-hidden />}>
          Tentar novamente
        </Botao>
      )}
    </div>
  )
}

export function Aviso({ tom = 'info', children }: { tom?: Tom; children: ReactNode }) {
  const Icone = tom === 'perigo' ? XCircle : tom === 'alerta' ? AlertTriangle : tom === 'ok' ? CheckCircle2 : Info
  return (
    <div
      className={clsx(
        'flex items-start gap-2 rounded-cartao p-3 text-sm',
        tom === 'ok' && 'bg-ok-fundo text-ok',
        tom === 'alerta' && 'bg-alerta-fundo text-alerta',
        tom === 'perigo' && 'bg-perigo-fundo text-perigo',
        (tom === 'info' || tom === 'neutro') && 'bg-info-fundo text-info',
      )}
    >
      <Icone className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex-1">{children}</div>
    </div>
  )
}

export function Esqueleto({ linhas = 4 }: { linhas?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label="Carregando">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="esqueleto h-10" />
      ))}
    </div>
  )
}

export function Rotulado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-texto-2">{rotulo}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  )
}

/* ------------------------------------------------------------------ modal e gaveta (dialog nativo: foco e Esc acessíveis) */

export function Modal({
  aberto,
  aoFechar,
  titulo,
  children,
  rodape,
  largura = 'md',
  lateral = false,
}: {
  aberto: boolean
  aoFechar: () => void
  titulo: string
  children: ReactNode
  rodape?: ReactNode
  largura?: 'sm' | 'md' | 'lg' | 'xl'
  lateral?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (aberto && !d.open) d.showModal()
    if (!aberto && d.open) d.close()
  }, [aberto])
  const tituloId = useId()
  return (
    <dialog
      ref={ref}
      aria-labelledby={tituloId}
      onCancel={(e) => {
        e.preventDefault()
        aoFechar()
      }}
      onClick={(e) => {
        if (e.target === ref.current) aoFechar()
      }}
      className={clsx(
        'bg-superficie p-0 shadow-2xl',
        lateral
          ? 'm-0 ml-auto h-dvh max-h-dvh w-full max-w-xl rounded-none'
          : clsx('m-auto w-[calc(100%-2rem)] rounded-modal', largura === 'sm' && 'max-w-md', largura === 'md' && 'max-w-xl', largura === 'lg' && 'max-w-3xl', largura === 'xl' && 'max-w-5xl'),
      )}
    >
      {aberto && (
        <div className={clsx('flex flex-col', lateral ? 'h-full' : 'max-h-[90dvh]')}>
          <header className="flex items-center justify-between gap-2 border-b border-borda px-5 py-4">
            <h2 id={tituloId} className="text-lg font-semibold">
              {titulo}
            </h2>
            <Botao variante="fantasma" tamanho="sm" onClick={aoFechar} aria-label="Fechar" className="size-9 px-0">
              <X className="size-5" aria-hidden />
            </Botao>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {rodape && <footer className="flex flex-wrap justify-end gap-2 border-t border-borda px-5 py-3">{rodape}</footer>}
        </div>
      )}
    </dialog>
  )
}

/* ------------------------------------------------------------------ abas */

export function Abas<T extends string>({ abas, ativa, aoMudar }: { abas: { id: T; rotulo: string; contador?: number }[]; ativa: T; aoMudar: (id: T) => void }) {
  return (
    <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-borda">
      {abas.map((a) => (
        <button
          key={a.id}
          role="tab"
          type="button"
          aria-selected={a.id === ativa}
          onClick={() => aoMudar(a.id)}
          className={clsx(
            '-mb-px min-h-11 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors',
            a.id === ativa ? 'border-primaria text-primaria' : 'border-transparent text-texto-2 hover:text-texto',
          )}
        >
          {a.rotulo}
          {a.contador !== undefined && <span className="ml-1.5 rounded-full bg-superficie-2 px-1.5 text-xs">{a.contador}</span>}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ avisos flutuantes */

export function Avisos() {
  const avisos = useAvisos((s) => s.avisos)
  const fechar = useAvisos((s) => s.fechar)
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(380px,calc(100%-2rem))] flex-col gap-2">
      {avisos.map((a) => (
        <div
          key={a.id}
          role={a.tipo === 'erro' ? 'alert' : 'status'}
          className={clsx(
            'pointer-events-auto flex items-start gap-2 rounded-cartao border p-3 text-sm shadow-lg',
            a.tipo === 'sucesso' && 'border-[var(--success-fg)]/30 bg-ok-fundo text-ok',
            a.tipo === 'erro' && 'border-[var(--danger-fg)]/30 bg-perigo-fundo text-perigo',
            a.tipo === 'info' && 'border-borda bg-superficie text-texto',
          )}
        >
          {a.tipo === 'sucesso' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : a.tipo === 'erro' ? <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> : <Info className="mt-0.5 size-4 shrink-0" aria-hidden />}
          <p className="flex-1">{a.texto}</p>
          <button type="button" onClick={() => fechar(a.id)} aria-label="Fechar aviso" className="opacity-70 hover:opacity-100">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ barra de progresso */

export function BarraProgresso({ valor, max = 1, rotulo, tom = 'info' }: { valor: number; max?: number; rotulo?: string; tom?: Tom }) {
  const pct = Math.max(0, Math.min(100, (valor / (max || 1)) * 100))
  return (
    <div className="flex items-center gap-2" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={valor} aria-label={rotulo}>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-superficie-2">
        <div
          className={clsx('h-full rounded-full', tom === 'perigo' ? 'bg-[var(--danger-fg)]' : tom === 'alerta' ? 'bg-[var(--warning-fg)]' : tom === 'ok' ? 'bg-[var(--success-fg)]' : 'bg-primaria')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ filtros recolhíveis no celular */

export function Filtros({ children, ativos = 0 }: { children: ReactNode; ativos?: number }) {
  const [aberto, setAberto] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 768px)').matches)
  return (
    <details open={aberto} onToggle={(e) => setAberto((e.target as HTMLDetailsElement).open)} className="group mb-4 md:[&>summary]:hidden">
      <summary className="mb-2 flex min-h-11 cursor-pointer list-none items-center justify-between rounded-campo border border-borda bg-superficie px-3 text-sm font-medium">
        <span>Filtros{ativos > 0 ? ` (${ativos} ativo${ativos > 1 ? 's' : ''})` : ''}</span>
        <span aria-hidden className="text-texto-2 transition-transform group-open:rotate-180">▾</span>
      </summary>
      {children}
    </details>
  )
}
