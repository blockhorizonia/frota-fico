import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import { Botao, cx } from './index'

export interface Coluna<T> {
  id: string
  titulo: string
  /** valor usado para ordenar e exportar */
  valor: (linha: T) => string | number | null
  render?: (linha: T) => ReactNode
  alinhar?: 'esquerda' | 'direita'
  /** mostrado no card do celular */
  noCartao?: boolean
  classe?: string
  /** permite quebrar linha (textos longos); por padrão o texto fica numa linha */
  quebrar?: boolean
}

export function Tabela<T>({
  colunas,
  linhas,
  chave,
  legenda,
  aoClicar,
  vazio,
  porPagina = 50,
  ordemInicial,
}: {
  colunas: Coluna<T>[]
  linhas: T[]
  chave: (linha: T) => string
  legenda: string
  aoClicar?: (linha: T) => void
  vazio?: ReactNode
  porPagina?: number
  ordemInicial?: { coluna: string; direcao: 'asc' | 'desc' }
}) {
  const [ordem, setOrdem] = useState(ordemInicial ?? null)
  const [pagina, setPagina] = useState(0)

  const ordenadas = useMemo(() => {
    if (!ordem) return linhas
    const col = colunas.find((c) => c.id === ordem.coluna)
    if (!col) return linhas
    const fator = ordem.direcao === 'asc' ? 1 : -1
    return [...linhas].sort((a, b) => {
      const va = col.valor(a)
      const vb = col.valor(b)
      if (va === vb) return 0
      if (va === null) return 1
      if (vb === null) return -1
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * fator
      return String(va).localeCompare(String(vb), 'pt-BR', { numeric: true }) * fator
    })
  }, [linhas, ordem, colunas])

  const totalPaginas = Math.max(1, Math.ceil(ordenadas.length / porPagina))
  const paginaAtual = Math.min(pagina, totalPaginas - 1)
  const visiveis = ordenadas.slice(paginaAtual * porPagina, (paginaAtual + 1) * porPagina)

  if (linhas.length === 0) return <>{vazio}</>

  const alternar = (id: string) => {
    setPagina(0)
    setOrdem((o) => (o?.coluna === id ? (o.direcao === 'asc' ? { coluna: id, direcao: 'desc' } : null) : { coluna: id, direcao: 'asc' }))
  }

  return (
    <div>
      {/* desktop */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{legenda}</caption>
          <thead>
            <tr className="border-b border-borda text-left text-xs uppercase tracking-wide text-texto-2">
              {colunas.map((c) => {
                const ativa = ordem?.coluna === c.id
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={!c.titulo ? undefined : ativa ? (ordem.direcao === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={cx('px-3 py-2 font-medium', c.alinhar === 'direita' && 'text-right')}
                  >
                    {c.titulo ? (
                      <button type="button" onClick={() => alternar(c.id)} className="inline-flex items-center gap-1 hover:text-texto">
                        {c.titulo}
                        {ativa && (ordem.direcao === 'asc' ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
                      </button>
                    ) : (
                      <span className="sr-only">{c.id === 'sel' ? 'Selecionar' : 'Ações'}</span>
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((linha) => (
              <tr
                key={chave(linha)}
                onClick={aoClicar ? () => aoClicar(linha) : undefined}
                className={cx('border-b border-borda last:border-0', aoClicar && 'cursor-pointer hover:bg-superficie-2')}
              >
                {colunas.map((c) => (
                  <td key={c.id} className={cx('px-3 py-2.5 align-middle', !c.quebrar && 'whitespace-nowrap', c.alinhar === 'direita' && 'num text-right', c.classe)}>
                    {c.render ? c.render(linha) : (c.valor(linha) ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* celular */}
      <ul className="space-y-2 md:hidden" aria-label={legenda}>
        {visiveis.map((linha) => {
          const doCartao = colunas.filter((c) => c.noCartao)
          const [primeira, ...resto] = doCartao.length > 0 ? doCartao : colunas.slice(0, 4)
          const conteudo = (
            <>
              <div className="mb-2 font-medium">{primeira ? (primeira.render ? primeira.render(linha) : primeira.valor(linha)) : null}</div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                {resto.map((c) => (
                  <div key={c.id}>
                    <dt className="text-[11px] uppercase tracking-wide text-texto-2">{c.titulo}</dt>
                    <dd className="text-sm">{c.render ? c.render(linha) : (c.valor(linha) ?? '—')}</dd>
                  </div>
                ))}
              </dl>
            </>
          )
          return (
            <li key={chave(linha)}>
              {aoClicar ? (
                <button type="button" onClick={() => aoClicar(linha)} className="w-full rounded-cartao border border-borda bg-superficie p-3 text-left hover:bg-superficie-2">
                  {conteudo}
                </button>
              ) : (
                <div className="rounded-cartao border border-borda bg-superficie p-3">{conteudo}</div>
              )}
            </li>
          )
        })}
      </ul>

      {totalPaginas > 1 && (
        <nav className="mt-3 flex items-center justify-between gap-2 text-sm text-texto-2" aria-label="Paginação">
          <span>
            {paginaAtual * porPagina + 1}–{Math.min((paginaAtual + 1) * porPagina, ordenadas.length)} de {ordenadas.length}
          </span>
          <div className="flex gap-2">
            <Botao tamanho="sm" onClick={() => setPagina(paginaAtual - 1)} disabled={paginaAtual === 0} aria-label="Página anterior">
              <ChevronLeft className="size-4" aria-hidden />
            </Botao>
            <Botao tamanho="sm" onClick={() => setPagina(paginaAtual + 1)} disabled={paginaAtual >= totalPaginas - 1} aria-label="Próxima página">
              <ChevronRight className="size-4" aria-hidden />
            </Botao>
          </div>
        </nav>
      )}
    </div>
  )
}
