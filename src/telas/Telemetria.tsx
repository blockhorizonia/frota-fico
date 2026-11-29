import { useMemo, useRef, useState } from 'react'
import { Gauge, Upload } from 'lucide-react'
import { Abas, Aviso, Botao, Cartao, Pagina, Selecao, Vazio } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { BotaoExportar, PlacaChip } from '../componentes/dominio'
import { useDerivados, usePermissoes } from '../estado/derivados'
import { useSessao } from '../estado/sessao'
import { avisar } from '../estado/notificacoes'
import { kmMensal } from '../lib/calculos'
import { lerCsv, lerXlsx } from '../lib/importacao/xlsx'
import { lerTelemetria, type ResultadoTelemetria } from '../lib/importacao/telemetria'
import { sha256 } from '../lib/importacao/executar'
import { mensagemDeErro } from '../lib/dados/base'
import { formatarData, formatarKm, formatarNumero } from '../lib/regras/formatos'
import { formatarDuracao } from '../lib/regras/duracao'
import { gravarJson } from '../lib/armazenamento/adapter'
import { carimbo, PASTA_IMPORTACOES } from '../lib/dados/caminhos'

type Aba = 'importar' | 'mensal'

export default function Telemetria() {
  const [aba, setAba] = useState<Aba>('mensal')
  const permissoes = usePermissoes()
  return (
    <Pagina titulo="Telemetria / KM" subtitulo="KM vindo do rastreador: define o KM atual, a preventiva e o KM mensal">
      <Abas<Aba>
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'mensal', rotulo: 'KM mensal' },
          ...(permissoes.editarVeiculos ? [{ id: 'importar' as const, rotulo: 'Importar arquivo do rastreador' }] : []),
        ]}
      />
      {aba === 'mensal' ? <KmMensal /> : <Importar />}
    </Pagina>
  )
}

function KmMensal() {
  const { ctx } = useDerivados()
  const base = useSessao((s) => s.base)
  const versao = useSessao((s) => s.versao)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const linhas = useMemo(() => (base ? kmMensal(base.telemetria) : []), [base, versao])
  const meses = [...new Set(linhas.map((l) => l.mes))].sort().reverse()
  const [mes, setMes] = useState(meses[0] ?? '')
  const filtradas = linhas.filter((l) => !mes || l.mes === mes)
  if (linhas.length === 0) return <Cartao><Vazio titulo="Sem telemetria importada" texto="Importe o arquivo diário do rastreador na aba ao lado." icone={<Gauge className="size-8" />} /></Cartao>
  return (
    <Cartao
      acoes={
        <BotaoExportar
          nome="km-mensal"
          titulo="KM mensal por placa"
          planilhas={() => [{ nome: 'KM mensal', cabecalho: ['Mês', 'Placa', 'Gerência', 'Responsável', 'Odômetro início', 'Odômetro fim', 'KM no mês', 'Parado com motor ligado'], linhas: filtradas.map((l) => { const v = ctx.veiculos.find((x) => x.dados.placa === l.placa)?.dados; return [l.mes, l.placa, ctx.nome('gerencias', v?.gerencia_id), ctx.nome('pessoas', v?.responsavel_direto_id), l.inicio, l.fim, l.km, formatarDuracao(l.ociosoSeg)] }) }]}
        />
      }
    >
      <div className="mb-4 max-w-xs">
        <Selecao rotulo="Mês" value={mes} onChange={(e) => setMes(e.target.value)} vazio="Todos" opcoes={meses.map((m) => ({ valor: m, rotulo: `${m.slice(5)}/${m.slice(0, 4)}` }))} />
      </div>
      <Tabela
        legenda="KM mensal por placa"
        linhas={filtradas}
        chave={(l) => `${l.placa}|${l.mes}`}
        ordemInicial={{ coluna: 'km', direcao: 'desc' }}
        colunas={[
          { id: 'mes', titulo: 'Mês', valor: (l) => l.mes, render: (l) => `${l.mes.slice(5)}/${l.mes.slice(0, 4)}` },
          { id: 'placa', titulo: 'Placa', valor: (l) => l.placa, render: (l) => <PlacaChip placa={l.placa} link={ctx.veiculos.some((v) => v.dados.placa === l.placa)} />, noCartao: true },
          { id: 'resp', titulo: 'Responsável', valor: (l) => ctx.nome('pessoas', ctx.veiculos.find((v) => v.dados.placa === l.placa)?.dados.responsavel_direto_id) },
          { id: 'ini', titulo: 'Odômetro início', valor: (l) => l.inicio, render: (l) => formatarNumero(l.inicio), alinhar: 'direita' },
          { id: 'fim', titulo: 'Odômetro fim', valor: (l) => l.fim, render: (l) => formatarNumero(l.fim), alinhar: 'direita' },
          { id: 'km', titulo: 'KM no mês', valor: (l) => l.km, render: (l) => formatarKm(l.km), alinhar: 'direita', noCartao: true },
          { id: 'ocioso', titulo: 'Motor ligado parado', valor: (l) => l.ociosoSeg, render: (l) => formatarDuracao(l.ociosoSeg), alinhar: 'direita', noCartao: true },
        ]}
      />
    </Cartao>
  )
}

function Importar() {
  const base = useSessao((s) => s.base)
  const entrada = useRef<HTMLInputElement>(null)
  const [arquivo, setArquivo] = useState<{ nome: string; hash: string; resultado: ResultadoTelemetria; repetido: string | null } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const placasCadastradas = new Set(base ? [...base.veiculos.keys()] : [])

  const ler = async (f: File) => {
    setErro(null)
    setArquivo(null)
    if (f.size > 50 * 1024 * 1024) return setErro('Arquivo maior que 50 MB')
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      const hash = await sha256(bytes)
      const ehZip = bytes[0] === 0x50 && bytes[1] === 0x4b
      const aba = ehZip ? lerXlsx(bytes).find((a) => /km|telemetr|plan|sheet/i.test(a.nome)) ?? lerXlsx(bytes)[0] : lerCsv(new TextDecoder().decode(bytes), f.name)
      if (!aba) throw new Error('Nenhuma aba encontrada')
      const resultado = lerTelemetria(aba, `tel-${hash.slice(0, 8)}`)
      if (resultado.linhas.length === 0) throw new Error('Nenhuma linha válida encontrada. Confira se o arquivo tem as colunas PLACA, DATA e ULTIMO ODOMETRO.')
      let repetido: string | null = null
      if (base) {
        for (const e of await base.adapter.listar(PASTA_IMPORTACOES)) {
          const t = await base.adapter.lerTexto(`${PASTA_IMPORTACOES}/${e.nome}/origem.json`).catch(() => null)
          if (t && t.includes(hash)) repetido = e.nome
        }
      }
      setArquivo({ nome: f.name, hash, resultado, repetido })
    } catch (e) {
      setErro(mensagemDeErro(e))
    }
  }

  const confirmar = async () => {
    if (!base || !arquivo) return
    setOcupado(true)
    try {
      const r = await base.salvarTelemetria(arquivo.resultado.linhas, `tel-${arquivo.hash.slice(0, 8)}`)
      const pasta = `${PASTA_IMPORTACOES}/${carimbo(new Date().toISOString())}__telemetria`
      await gravarJson(base.adapter, `${pasta}/origem.json`, { arquivo: arquivo.nome, sha256: arquivo.hash, importado_em: new Date().toISOString(), importado_por: base.obterAutor(), situacao: 'concluida' })
      await gravarJson(base.adapter, `${pasta}/relatorio.json`, { novas: r.novas, atualizadas: r.atualizadas, erros: arquivo.resultado.erros, avisos: arquivo.resultado.avisos })
      avisar.sucesso(`Telemetria importada: ${r.novas} nova(s), ${r.atualizadas} atualizada(s)`)
      setArquivo(null)
    } catch (e) {
      setErro(mensagemDeErro(e))
    } finally {
      setOcupado(false)
    }
  }

  const semCadastro = arquivo ? arquivo.resultado.placasEncontradas.filter((p) => !placasCadastradas.has(p)) : []
  const datas = arquivo ? arquivo.resultado.linhas.map((l) => l.data).sort() : []
  return (
    <Cartao titulo="Importar arquivo do rastreador (XLSX ou CSV)">
      <p className="mb-3 text-sm text-texto-2">Colunas esperadas: PLACA, NOME, TIPO, DATA, KMS. PERCORRIDOS, PRIMER ODOMETRO, ULTIMO ODOMETRO, HRS. CONDUCCION, HRS. PARADO, HRS. PARADO COM MOTOR LIGADO. Reimportar o mesmo dia de uma placa substitui a linha (não duplica). O arquivo é lido só no seu computador.</p>
      <Botao icone={<Upload className="size-4" aria-hidden />} onClick={() => entrada.current?.click()}>
        Escolher arquivo
      </Botao>
      <input ref={entrada} type="file" accept=".xlsx,.xlsm,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void ler(f) }} />
      {erro && <div className="mt-4"><Aviso tom="perigo">{erro}</Aviso></div>}
      {arquivo && (
        <div className="mt-4 space-y-3">
          {arquivo.repetido && <Aviso tom="alerta">Este mesmo arquivo já foi importado ({arquivo.repetido}). Importar de novo não duplica linhas, só atualiza.</Aviso>}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-cartao bg-superficie-2 p-3"><p className="text-xs text-texto-2">Linhas válidas</p><p className="num text-xl font-semibold">{formatarNumero(arquivo.resultado.linhas.length)}</p></div>
            <div className="rounded-cartao bg-superficie-2 p-3"><p className="text-xs text-texto-2">Com erro (ignoradas)</p><p className="num text-xl font-semibold">{arquivo.resultado.erros.length}</p></div>
            <div className="rounded-cartao bg-superficie-2 p-3"><p className="text-xs text-texto-2">Placas</p><p className="num text-xl font-semibold">{arquivo.resultado.placasEncontradas.length}</p></div>
            <div className="rounded-cartao bg-superficie-2 p-3"><p className="text-xs text-texto-2">Período</p><p className="text-sm font-semibold">{formatarData(datas[0])} a {formatarData(datas[datas.length - 1])}</p></div>
          </div>
          {semCadastro.length > 0 && <Aviso tom="alerta">Placas sem cadastro (os dados são guardados e aparecem quando o veículo for cadastrado): {semCadastro.join(', ')}</Aviso>}
          {arquivo.resultado.avisos.length > 0 && <Aviso>{arquivo.resultado.avisos.length} linha(s) com odômetro final menor que o inicial: o odômetro inicial foi descartado e o final mantido.</Aviso>}
          {arquivo.resultado.erros.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer">Ver linhas com erro</summary>
              <ul className="mt-2 max-h-48 overflow-auto text-xs">
                {arquivo.resultado.erros.map((e) => <li key={e.linha}>Linha {e.linha}: {e.motivo} ({e.valor})</li>)}
              </ul>
            </details>
          )}
          <div className="flex gap-2">
            <Botao onClick={() => setArquivo(null)}>Cancelar</Botao>
            <Botao variante="primario" carregando={ocupado} onClick={() => void confirmar()}>Confirmar importação</Botao>
          </div>
        </div>
      )}
    </Cartao>
  )
}
