import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react'
import { Abas, Aviso, Badge, Botao, BarraProgresso, Cartao, Pagina, Selecao, Vazio } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { useSessao } from '../estado/sessao'
import { usePermissoes } from '../estado/derivados'
import { avisar } from '../estado/notificacoes'
import { lerXlsx } from '../lib/importacao/xlsx'
import { analisarPlanilha, type AnalisePlanilha, type ProblemaImportacao } from '../lib/importacao/planilha-rev06'
import { CADASTROS_NORMALIZADOS, executarImportacao, importacaoAnterior, montarPlano, sha256, sugerirMapas, type ResultadoImportacao } from '../lib/importacao/executar'
import type { Destino, MapaNormalizacao } from '../lib/importacao/normalizacao'
import { mensagemDeErro } from '../lib/dados/base'
import { NOMES_CADASTRO, type TipoCadastro } from '../lib/esquemas'
import { formatarDataHora, formatarNumero } from '../lib/regras/formatos'

type Etapa = 'arquivo' | 'normalizar' | 'simular' | 'gravando' | 'pronto'

export default function Importacao() {
  const base = useSessao((s) => s.base)
  const permissoes = usePermissoes()
  const entrada = useRef<HTMLInputElement>(null)
  const [etapa, setEtapa] = useState<Etapa>('arquivo')
  const [arquivo, setArquivo] = useState<{ nome: string; hash: string; jaImportado: string | null } | null>(null)
  const [analise, setAnalise] = useState<AnalisePlanilha | null>(null)
  const [mapas, setMapas] = useState<Record<TipoCadastro, MapaNormalizacao> | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [lendo, setLendo] = useState(false)
  const [progresso, setProgresso] = useState({ feito: 0, total: 1, etapa: '' })
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)

  const plano = useMemo(() => (base && analise && mapas && etapa === 'simular' ? montarPlano(base, analise, mapas) : null), [base, analise, mapas, etapa])

  if (!permissoes.configuracoes) return <Pagina titulo="Importar planilha"><Cartao><Vazio titulo="Somente administradores podem importar." /></Cartao></Pagina>
  if (!base) return null

  const ler = async (f: File) => {
    setErro(null)
    setLendo(true)
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      const hash = await sha256(bytes)
      const abas = lerXlsx(bytes)
      const a = analisarPlanilha(abas)
      if (a.veiculos.length === 0) throw new Error('Não encontrei veículos na aba 01_INVENTÁRIO. Confira se é a planilha de inventário (Rev 06).')
      setArquivo({ nome: f.name, hash, jaImportado: await importacaoAnterior(base, hash) })
      setAnalise(a)
      setMapas(sugerirMapas(base, a))
      setEtapa('normalizar')
    } catch (e) {
      setErro(mensagemDeErro(e))
    } finally {
      setLendo(false)
    }
  }

  const gravar = async () => {
    if (!plano || !analise || !arquivo) return
    setEtapa('gravando')
    try {
      const r = await executarImportacao(base, plano, analise, { nomeArquivo: arquivo.nome, sha256: arquivo.hash }, (feito, total, e) => setProgresso({ feito, total, etapa: e }))
      setResultado(r)
      setEtapa('pronto')
      avisar.sucesso('Importação concluída')
    } catch (e) {
      setErro(`A importação parou: ${mensagemDeErro(e)}. Importe o mesmo arquivo de novo para continuar de onde parou.`)
      setEtapa('simular')
    }
  }

  return (
    <Pagina titulo="Importar planilha" subtitulo="Migração da planilha Inventário_Manutenção_Reservas (Rev 06). O arquivo é lido só no seu computador.">
      <ol className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Etapas">
        {(['arquivo', 'normalizar', 'simular', 'pronto'] as const).map((e, i) => (
          <li key={e} className={`rounded-full px-3 py-1 ${etapa === e || (e === 'simular' && etapa === 'gravando') ? 'bg-primaria text-sobre-primaria' : 'bg-superficie-2 text-texto-2'}`} aria-current={etapa === e ? 'step' : undefined}>
            {i + 1}. {{ arquivo: 'Arquivo', normalizar: 'Padronizar nomes', simular: 'Conferir e gravar', pronto: 'Pronto' }[e]}
          </li>
        ))}
      </ol>
      {erro && <div className="mb-4"><Aviso tom="perigo">{erro}</Aviso></div>}

      {etapa === 'arquivo' && (
        <Cartao>
          <Vazio
            icone={<FileSpreadsheet className="size-10" />}
            titulo="Escolha a planilha .xlsm"
            texto="Serão lidas as abas 01_INVENTÁRIO, 02_MANUTENÇÃO, KM Atual e FISCAIS. Dashboard, histórico trimestral e KM mensal passam a ser calculados. A coluna de senha de cartão é descartada."
            acao={<Botao variante="primario" carregando={lendo} icone={<Upload className="size-4" aria-hidden />} onClick={() => entrada.current?.click()}>Escolher arquivo</Botao>}
          />
          <input ref={entrada} type="file" accept=".xlsm,.xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void ler(f) }} />
        </Cartao>
      )}

      {etapa === 'normalizar' && mapas && analise && (
        <Normalizar mapas={mapas} setMapas={setMapas} base={base} aoVoltar={() => setEtapa('arquivo')} aoAvancar={() => setEtapa('simular')} />
      )}

      {(etapa === 'simular' || etapa === 'gravando') && plano && analise && arquivo && (
        <div className="space-y-4">
          {arquivo.jaImportado && <Aviso tom="alerta">Este mesmo arquivo já foi importado em {formatarDataHora(arquivo.jaImportado)}. Itens que já existem serão pulados (nada é duplicado).</Aviso>}
          {analise.colunasDescartadas.length > 0 && <Aviso tom="ok">Coluna(s) descartada(s) por segurança: {analise.colunasDescartadas.join(', ')}. Nenhuma senha é gravada.</Aviso>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            {[
              ['Veículos', plano.veiculos.length],
              ['…fora do inventário (viram desmobilizados)', analise.veiculosForaInventario.length],
              ['Ordens de serviço', plano.ordens.length],
              ['Reservas', plano.reservas.length],
              ['Linhas de telemetria', analise.telemetria?.linhas.length ?? 0],
              ['Fiscais (usuários)', plano.usuariosNovos.length],
              ['Itens de cadastro novos', Object.values(plano.cadastrosNovos).reduce((s, l) => s + l.length, 0)],
            ].map(([r, v]) => (
              <div key={String(r)} className="rounded-cartao border border-borda bg-superficie p-3">
                <p className="text-xs text-texto-2">{r}</p>
                <p className="num text-2xl font-semibold">{formatarNumero(Number(v))}</p>
              </div>
            ))}
          </div>
          <Problemas problemas={plano.problemas} />
          {etapa === 'gravando' ? (
            <Cartao titulo="Gravando na pasta…">
              <p className="mb-2 text-sm" role="status">{progresso.etapa} · {progresso.feito} de {progresso.total}</p>
              <BarraProgresso valor={progresso.feito} max={progresso.total} rotulo="Progresso da importação" />
              <p className="mt-2 text-xs text-texto-2">Não feche esta aba. Cada item ganha sua pasta com o histórico.</p>
            </Cartao>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              <Botao onClick={() => setEtapa('normalizar')}>Voltar</Botao>
              <Botao variante="primario" onClick={() => void gravar()}>Gravar na pasta de dados</Botao>
            </div>
          )}
        </div>
      )}

      {etapa === 'pronto' && resultado && (
        <Cartao>
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <CheckCircle2 className="size-10 text-ok" aria-hidden />
            <h2 className="text-lg font-semibold">Importação concluída</h2>
            <p className="text-sm text-texto-2">
              {resultado.criados.veiculos} veículos · {resultado.criados.ordens} OS · {resultado.criados.reservas} reservas · {formatarNumero(resultado.criados.telemetria)} linhas de telemetria · {resultado.criados.cadastros} itens de cadastro · {resultado.criados.usuarios} usuários
              {resultado.ignorados > 0 && ` · ${resultado.ignorados} já existiam e foram pulados`}
            </p>
            {resultado.erros.length > 0 && <Aviso tom="alerta">{resultado.erros.length} item(ns) não gravado(s). Veja em {resultado.pasta}/relatorio.json.</Aviso>}
            <p className="text-xs text-texto-2">Relatório salvo em <code>{resultado.pasta}</code>{resultado.backup && <> · backup anterior em <code>{resultado.backup}</code></>}</p>
            <Link to="/" className="mt-2 inline-flex h-10 items-center rounded-campo bg-primaria px-4 text-sm font-medium text-sobre-primaria">Ir para o painel</Link>
          </div>
        </Cartao>
      )}
    </Pagina>
  )
}

function Normalizar({ mapas, setMapas, base, aoVoltar, aoAvancar }: { mapas: Record<TipoCadastro, MapaNormalizacao>; setMapas: (m: Record<TipoCadastro, MapaNormalizacao>) => void; base: NonNullable<ReturnType<typeof useSessao.getState>['base']>; aoVoltar: () => void; aoAvancar: () => void }) {
  const tipos = CADASTROS_NORMALIZADOS.filter((t) => (mapas[t]?.valores.length ?? 0) > 0)
  const [tipo, setTipo] = useState<TipoCadastro>(tipos.includes('oficinas') ? 'oficinas' : (tipos[0] ?? 'locadoras'))
  const mapa = mapas[tipo]
  const nomesNovos = [...new Set(mapa.valores.map((v) => (v.destino.tipo === 'novo' ? v.destino.nome : null)).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b))
  const opcoes = [
    ...base.cadastros[tipo].itens.map((i) => ({ valor: `e:${i.id}`, rotulo: `${i.nome} (já cadastrado)` })),
    ...nomesNovos.map((n) => ({ valor: `n:${n}`, rotulo: `${n} (novo)` })),
    { valor: 'x:', rotulo: 'Ignorar (deixar em branco)' },
  ]
  const valorDe = (d: Destino) => (d.tipo === 'existente' ? `e:${d.id}` : d.tipo === 'novo' ? `n:${d.nome}` : 'x:')
  const mudar = (original: string, valor: string) => {
    const destino: Destino = valor.startsWith('e:') ? { tipo: 'existente', id: valor.slice(2) } : valor.startsWith('n:') ? { tipo: 'novo', nome: valor.slice(2) } : { tipo: 'ignorar' }
    setMapas({ ...mapas, [tipo]: { ...mapa, valores: mapa.valores.map((v) => (v.original === original ? { ...v, destino, motivo: 'Ajustado por você' } : v)) } })
  }
  const separar = (original: string) => {
    const nome = original.trim()
    setMapas({ ...mapas, [tipo]: { ...mapa, valores: mapa.valores.map((v) => (v.original === original ? { ...v, destino: { tipo: 'novo', nome }, motivo: 'Separado por você' } : v)) } })
  }
  const agrupados = mapa.valores.filter((v) => v.motivo.startsWith('Agrupado') || v.motivo.startsWith('Parecido')).length
  return (
    <Cartao
      titulo="Padronize os nomes antes de gravar"
      acoes={
        <>
          <Botao onClick={aoVoltar}>Voltar</Botao>
          <Botao variante="primario" onClick={aoAvancar}>Continuar</Botao>
        </>
      }
    >
      <p className="mb-3 text-sm text-texto-2">Valores escritos de formas diferentes (ex.: “Oficina Sol” e “oficina sol”) foram agrupados automaticamente. Confira, mude o destino se precisar, e clique em Continuar. Estes mapeamentos ficam salvos para as próximas importações.</p>
      <Abas<TipoCadastro> ativa={tipo} aoMudar={setTipo} abas={tipos.map((t) => ({ id: t, rotulo: NOMES_CADASTRO[t], contador: mapas[t].valores.length }))} />
      {agrupados > 0 && <p className="mb-2 text-xs text-texto-2">{agrupados} valor(es) agrupado(s) neste cadastro.</p>}
      <Tabela
        legenda={`Padronização de ${NOMES_CADASTRO[tipo]}`}
        linhas={mapa.valores}
        chave={(v) => v.original}
        porPagina={100}
        colunas={[
          { id: 'orig', titulo: 'Na planilha', valor: (v) => v.original, render: (v) => <span className="font-medium">{v.original}</span>, noCartao: true },
          { id: 'qtd', titulo: 'Vezes', valor: (v) => v.quantidade, alinhar: 'direita', noCartao: true },
          {
            id: 'dest',
            titulo: 'Vai para',
            valor: (v) => valorDe(v.destino),
            render: (v) => (
              <div className="flex items-center gap-2">
                <Selecao rotulo={`Destino de ${v.original}`} className="min-w-56 [&>label]:sr-only" value={valorDe(v.destino)} onChange={(e) => mudar(v.original, e.target.value)} opcoes={opcoes} />
                {v.motivo.startsWith('Agrupado') && <Botao tamanho="sm" variante="fantasma" onClick={() => separar(v.original)}>Separar</Botao>}
              </div>
            ),
            noCartao: true,
          },
          { quebrar: true, id: 'mot', titulo: 'Por quê', valor: (v) => v.motivo, render: (v) => <span className="text-xs text-texto-2">{v.motivo}{v.parecidos.length > 0 && <><br /><Badge tom="alerta">Confira: parecido com {v.parecidos.slice(0, 3).join(', ')}</Badge></>}</span> },
        ]}
      />
    </Cartao>
  )
}

function Problemas({ problemas }: { problemas: ProblemaImportacao[] }) {
  const [nivel, setNivel] = useState<'todos' | ProblemaImportacao['nivel']>('aviso')
  const filtrados = problemas.filter((p) => nivel === 'todos' || p.nivel === nivel)
  const contagem = (n: ProblemaImportacao['nivel']) => problemas.filter((p) => p.nivel === n).length
  return (
    <Cartao titulo="O que a conferência encontrou na planilha">
      <p className="mb-3 text-sm text-texto-2">Nada aqui impede a importação. Os avisos mostram dados da planilha que merecem revisão depois (o relatório completo fica salvo na pasta).</p>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por nível">
        {(['erro', 'aviso', 'info', 'todos'] as const).map((n) => (
          <Botao key={n} tamanho="sm" variante={nivel === n ? 'primario' : 'secundario'} aria-pressed={nivel === n} onClick={() => setNivel(n)}>
            {{ erro: 'Erros', aviso: 'Avisos', info: 'Informações', todos: 'Todos' }[n]} ({n === 'todos' ? problemas.length : contagem(n)})
          </Botao>
        ))}
      </div>
      <Tabela
        legenda="Problemas encontrados na planilha"
        linhas={filtrados}
        chave={(p) => `${p.aba}|${p.linha}|${p.coluna}|${p.motivo}|${p.valor}`}
        vazio={<Vazio titulo="Nada neste nível" />}
        colunas={[
          { id: 'nivel', titulo: 'Nível', valor: (p) => p.nivel, render: (p) => <Badge tom={p.nivel === 'erro' ? 'perigo' : p.nivel === 'aviso' ? 'alerta' : 'info'}>{p.nivel}</Badge>, noCartao: true },
          { id: 'onde', titulo: 'Onde', valor: (p) => `${p.aba} ${p.linha ?? ''}`, render: (p) => <span className="text-xs">{p.aba}{p.linha ? `, linha ${p.linha}` : ''}{p.coluna ? `, col. ${p.coluna}` : ''}</span>, noCartao: true },
          { id: 'valor', titulo: 'Valor', valor: (p) => p.valor, render: (p) => <code className="text-xs">{p.valor ?? '—'}</code> },
          { quebrar: true, id: 'motivo', titulo: 'O que aconteceu', valor: (p) => p.motivo, noCartao: true },
        ]}
      />
    </Cartao>
  )
}
