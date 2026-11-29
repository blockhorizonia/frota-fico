import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, BellOff, Info, XCircle } from 'lucide-react'
import { Botao, Cartao, Pagina, Vazio, cx } from '../componentes/ui'
import { useAlertas } from '../estado/derivados'

const CHAVE = 'frota-fico:alertas-vistos'
function lerVistos(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CHAVE) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

export default function Alertas() {
  const alertas = useAlertas()
  const [vistos, setVistos] = useState(lerVistos)
  const [mostrarVistos, setMostrarVistos] = useState(false)
  const marcar = (ids: string[]) => {
    const novo = new Set([...vistos, ...ids])
    setVistos(novo)
    try {
      localStorage.setItem(CHAVE, JSON.stringify([...novo].slice(-2000)))
    } catch {
      /* sem armazenamento: só nesta sessão */
    }
  }
  const visiveis = alertas.filter((a) => mostrarVistos || !vistos.has(a.id))
  return (
    <Pagina
      titulo="Alertas"
      subtitulo={`${alertas.length} alerta(s) · os da sua carteira aparecem primeiro`}
      acoes={
        <>
          <Botao onClick={() => setMostrarVistos((m) => !m)}>{mostrarVistos ? 'Ocultar vistos' : 'Mostrar vistos'}</Botao>
          <Botao onClick={() => marcar(visiveis.map((a) => a.id))} disabled={visiveis.length === 0}>
            Marcar todos como vistos
          </Botao>
        </>
      }
    >
      <Cartao>
        {visiveis.length === 0 ? (
          <Vazio titulo="Nenhum alerta pendente" icone={<BellOff className="size-8" />} />
        ) : (
          <ul className="divide-y divide-borda">
            {visiveis.map((a) => {
              const Icone = a.nivel === 'critico' ? XCircle : a.nivel === 'atencao' ? AlertTriangle : Info
              return (
                <li key={a.id} className={cx('flex items-start gap-3 py-3', vistos.has(a.id) && 'opacity-60')}>
                  <Icone className={cx('mt-0.5 size-5 shrink-0', a.nivel === 'critico' ? 'text-perigo' : a.nivel === 'atencao' ? 'text-alerta' : 'text-info')} aria-label={a.nivel === 'critico' ? 'Crítico' : a.nivel === 'atencao' ? 'Atenção' : 'Informação'} />
                  <div className="flex-1">
                    <Link to={a.link} className="font-medium hover:underline">
                      {a.titulo}
                    </Link>
                    <p className="text-sm text-texto-2">{a.detalhe}</p>
                  </div>
                  {!vistos.has(a.id) && (
                    <Botao tamanho="sm" variante="fantasma" onClick={() => marcar([a.id])}>
                      Visto
                    </Botao>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Cartao>
    </Pagina>
  )
}
