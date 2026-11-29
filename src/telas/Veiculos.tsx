import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Car, Plus, Users } from 'lucide-react'
import { Botao, Campo, Cartao, Filtros, Modal, Pagina, Selecao, Vazio } from '../componentes/ui'
import { Tabela, type Coluna } from '../componentes/ui/tabela'
import { BadgePreventiva, BadgeTroca, BadgeVeiculo, BotaoExportar, PlacaChip } from '../componentes/dominio'
import { useDerivados, usePermissoes } from '../estado/derivados'
import { useSessao } from '../estado/sessao'
import { avisar } from '../estado/notificacoes'
import { FormVeiculo } from './VeiculoForm'
import { NOMES_STATUS_VEICULO, STATUS_VEICULO } from '../lib/esquemas'
import type { VeiculoDerivado } from '../lib/calculos'
import { formatarData, formatarKm } from '../lib/regras/formatos'
import { mensagemDeErro } from '../lib/dados/base'
import { atualizarVeiculo } from '../lib/servicos/operacoes'

export default function Veiculos() {
  const { ctx, veiculos } = useDerivados()
  const permissoes = usePermissoes()
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const [busca, setBusca] = useState('')
  const [status, setStatus] = useState(params.get('status') ?? 'nao_desmob')
  const [fiscal, setFiscal] = useState(params.get('fiscal') ?? '')
  const [gerencia, setGerencia] = useState(permissoes.filtraGerencia?.[0] ?? params.get('gerencia') ?? '')
  const [locadora, setLocadora] = useState('')
  const [baseF, setBaseF] = useState('')
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [massa, setMassa] = useState(false)
  const novo = params.get('novo') === '1'

  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return veiculos.filter((d) => {
      const v = d.registro.dados
      if (status === 'nao_desmob' && v.status === 'desmobilizado') return false
      if (status && status !== 'nao_desmob' && v.status !== status) return false
      if (fiscal && v.fiscal_usuario_id !== (fiscal === '__sem__' ? null : fiscal)) return false
      if (gerencia && v.gerencia_id !== gerencia) return false
      if (locadora && v.locadora_id !== locadora) return false
      if (baseF && v.base_id !== baseF) return false
      if (t) {
        const alvo = `${v.placa} ${ctx.nome('pessoas', v.responsavel_direto_id)} ${ctx.nome('modelos', v.modelo_id)}`.toLowerCase()
        if (!alvo.includes(t)) return false
      }
      return true
    })
  }, [veiculos, busca, status, fiscal, gerencia, locadora, baseF, ctx])

  const colunas: Coluna<VeiculoDerivado>[] = [
    ...(permissoes.editarVeiculos
      ? [
          {
            id: 'sel',
            titulo: '',
            valor: () => null,
            render: (d: VeiculoDerivado) => (
              <input
                type="checkbox"
                aria-label={`Selecionar ${d.registro.dados.placa}`}
                className="size-4 accent-[var(--primary)]"
                checked={selecionados.has(d.registro.dados.placa)}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const s = new Set(selecionados)
                  if (e.target.checked) s.add(d.registro.dados.placa)
                  else s.delete(d.registro.dados.placa)
                  setSelecionados(s)
                }}
              />
            ),
          } satisfies Coluna<VeiculoDerivado>,
        ]
      : []),
    { id: 'placa', titulo: 'Placa', valor: (d) => d.registro.dados.placa, render: (d) => <PlacaChip placa={d.registro.dados.placa} />, noCartao: true },
    { id: 'modelo', titulo: 'Modelo', valor: (d) => ctx.nome('modelos', d.registro.dados.modelo_id), noCartao: true },
    { id: 'status', titulo: 'Status', valor: (d) => NOMES_STATUS_VEICULO[d.registro.dados.status], render: (d) => <BadgeVeiculo status={d.registro.dados.status} />, noCartao: true },
    { id: 'gerencia', titulo: 'Gerência', valor: (d) => ctx.nome('gerencias', d.registro.dados.gerencia_id) },
    { id: 'responsavel', titulo: 'Responsável', valor: (d) => ctx.nome('pessoas', d.registro.dados.responsavel_direto_id), noCartao: true },
    { id: 'fiscal', titulo: 'Fiscal', valor: (d) => ctx.nomeUsuario(d.registro.dados.fiscal_usuario_id) },
    { id: 'base', titulo: 'Base', valor: (d) => ctx.nome('bases', d.registro.dados.base_id) },
    { id: 'km', titulo: 'KM atual', valor: (d) => d.kmAtual, render: (d) => formatarKm(d.kmAtual), alinhar: 'direita', noCartao: true },
    { id: 'prev', titulo: 'Preventiva', valor: (d) => d.preventiva.status, render: (d) => <BadgePreventiva status={d.preventiva.status} />, noCartao: true },
    { id: 'troca', titulo: 'Troca', valor: (d) => d.diasAtivo, render: (d) => <BadgeTroca status={d.troca} /> },
    { id: 'report', titulo: 'Último report', valor: (d) => d.ultimoReport, render: (d) => formatarData(d.ultimoReport) },
  ]

  return (
    <Pagina
      titulo="Veículos"
      subtitulo={`${filtrados.length} de ${veiculos.length} veículos`}
      acoes={
        <>
          <BotaoExportar
            nome="inventario"
            titulo="Inventário de veículos"
            planilhas={() => [
              {
                nome: 'Inventário',
                cabecalho: ['Placa', 'Status', 'Modelo', 'Categoria', 'Combustível', 'Locadora', 'Contrato', 'Valor mensal (R$)', 'Mobilização', 'Dias ativo', 'Gerência', 'Gerente geral', 'Gerente direto', 'Responsável', 'Fiscal', 'Base', 'Regional', 'Pacotes', 'KM atual', 'KM últ. preventiva', 'Preventiva', 'Troca', 'Último report', 'Observações'],
                linhas: filtrados.map((d) => {
                  const v = d.registro.dados
                  return [
                    v.placa,
                    NOMES_STATUS_VEICULO[v.status],
                    ctx.nome('modelos', v.modelo_id),
                    ctx.nome('categorias', v.categoria_id),
                    ctx.nome('combustiveis', v.combustivel_id),
                    ctx.nome('locadoras', v.locadora_id),
                    v.contrato_locadora_numero,
                    v.valor_mensal_centavos !== null ? v.valor_mensal_centavos / 100 : null,
                    formatarData(v.data_mobilizacao),
                    d.diasAtivo,
                    ctx.nome('gerencias', v.gerencia_id),
                    ctx.nome('pessoas', v.gerente_geral_id),
                    ctx.nome('pessoas', v.gerente_direto_id),
                    ctx.nome('pessoas', v.responsavel_direto_id),
                    ctx.nomeUsuario(v.fiscal_usuario_id),
                    ctx.nome('bases', v.base_id),
                    v.atende_todas_regionais ? 'Todas' : ctx.nome('regionais', v.regional_id),
                    v.pacote_ids.map((p) => ctx.nome('pacotes', p)).join(', '),
                    d.kmAtual,
                    v.km_ultima_preventiva,
                    d.preventiva.status,
                    d.troca,
                    formatarData(d.ultimoReport),
                    v.observacoes,
                  ]
                }),
              },
            ]}
          />
          {permissoes.editarVeiculos && (
            <Botao variante="primario" icone={<Plus className="size-4" aria-hidden />} onClick={() => setParams({ novo: '1' })}>
              Novo veículo
            </Botao>
          )}
        </>
      }
    >
      <Cartao>
        <Filtros ativos={[busca, fiscal, locadora, baseF].filter(Boolean).length + (status !== 'nao_desmob' ? 1 : 0) + (gerencia && !permissoes.filtraGerencia?.length ? 1 : 0)}>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Campo rotulo="Buscar" type="search" placeholder="Placa, responsável, modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Selecao
            rotulo="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            opcoes={[{ valor: 'nao_desmob', rotulo: 'Todos exceto desmobilizados' }, ...STATUS_VEICULO.map((s) => ({ valor: s, rotulo: NOMES_STATUS_VEICULO[s] }))]}
            vazio="Todos"
          />
          <Selecao rotulo="Fiscal" value={fiscal} onChange={(e) => setFiscal(e.target.value)} vazio="Todos" opcoes={[{ valor: '__sem__', rotulo: 'Sem fiscal' }, ...ctx.usuarios.filter((u) => u.perfil === 'fiscal').map((u) => ({ valor: u.id, rotulo: u.nome }))]} />
          <Selecao rotulo="Gerência" value={gerencia} onChange={(e) => setGerencia(e.target.value)} vazio="Todas" disabled={!!permissoes.filtraGerencia?.length} opcoes={ctx.cadastros.gerencias.map((g) => ({ valor: g.id, rotulo: g.nome }))} />
          <Selecao rotulo="Locadora" value={locadora} onChange={(e) => setLocadora(e.target.value)} vazio="Todas" opcoes={ctx.cadastros.locadoras.map((g) => ({ valor: g.id, rotulo: g.nome }))} />
          <Selecao rotulo="Base" value={baseF} onChange={(e) => setBaseF(e.target.value)} vazio="Todas" opcoes={ctx.cadastros.bases.map((g) => ({ valor: g.id, rotulo: g.nome }))} />
        </div>
        </Filtros>
        {selecionados.size > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-cartao bg-primaria-suave p-2 text-sm">
            <span className="font-medium">{selecionados.size} selecionado(s)</span>
            <Botao tamanho="sm" icone={<Users className="size-4" aria-hidden />} onClick={() => setMassa(true)}>
              Trocar fiscal ou base
            </Botao>
            <Botao tamanho="sm" variante="fantasma" onClick={() => setSelecionados(new Set())}>
              Limpar seleção
            </Botao>
          </div>
        )}
        <Tabela
          colunas={colunas}
          linhas={filtrados}
          chave={(d) => d.registro.dados.placa}
          legenda="Lista de veículos"
          aoClicar={(d) => navegar(`/veiculos/${d.registro.dados.placa}`)}
          ordemInicial={{ coluna: 'placa', direcao: 'asc' }}
          vazio={<Vazio titulo="Nenhum veículo encontrado" texto="Ajuste os filtros ou cadastre um veículo." icone={<Car className="size-8" />} />}
        />
      </Cartao>
      <FormVeiculo placa={null} aberto={novo} aoFechar={() => setParams({})} aoSalvar={(p) => navegar(`/veiculos/${p}`)} />
      <AlteracaoEmMassa aberto={massa} placas={[...selecionados]} aoFechar={() => setMassa(false)} aoConcluir={() => setSelecionados(new Set())} />
    </Pagina>
  )
}

function AlteracaoEmMassa({ aberto, placas, aoFechar, aoConcluir }: { aberto: boolean; placas: string[]; aoFechar: () => void; aoConcluir: () => void }) {
  const base = useSessao((s) => s.base)
  const [fiscal, setFiscal] = useState('')
  const [baseId, setBaseId] = useState('')
  const [ocupado, setOcupado] = useState(false)
  if (!base) return null
  const aplicar = async () => {
    setOcupado(true)
    let ok = 0
    const falhas: string[] = []
    for (const placa of placas) {
      const r = base.veiculos.get(placa)
      if (!r) continue
      try {
        await atualizarVeiculo(
          base,
          { ...r.dados, fiscal_usuario_id: fiscal ? (fiscal === '__sem__' ? null : fiscal) : r.dados.fiscal_usuario_id, base_id: baseId ? baseId : r.dados.base_id },
          r.meta.ultimo_evento_id,
          'Alteração em massa',
        )
        ok += 1
      } catch (e) {
        falhas.push(`${placa}: ${mensagemDeErro(e)}`)
      }
    }
    setOcupado(false)
    if (falhas.length) avisar.erro(`${ok} alterado(s); ${falhas.length} falha(s): ${falhas.slice(0, 3).join('; ')}`)
    else avisar.sucesso(`${ok} veículo(s) alterado(s)`)
    aoConcluir()
    aoFechar()
  }
  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={`Alterar ${placas.length} veículo(s)`}
      largura="sm"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" carregando={ocupado} disabled={!fiscal && !baseId} onClick={() => void aplicar()}>
            Aplicar
          </Botao>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-texto-2">Cada veículo recebe seu próprio registro no histórico.</p>
        <Selecao rotulo="Novo fiscal" value={fiscal} onChange={(e) => setFiscal(e.target.value)} vazio="Não alterar" opcoes={[{ valor: '__sem__', rotulo: 'Sem fiscal' }, ...base.usuarios.filter((u) => u.perfil === 'fiscal' && u.ativo).map((u) => ({ valor: u.id, rotulo: u.nome }))]} />
        <Selecao rotulo="Nova base" value={baseId} onChange={(e) => setBaseId(e.target.value)} vazio="Não alterar" opcoes={base.cadastros.bases.itens.filter((b) => b.ativo).map((b) => ({ valor: b.id, rotulo: b.nome }))} />
      </div>
    </Modal>
  )
}
