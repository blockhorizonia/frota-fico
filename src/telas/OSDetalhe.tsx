import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Edit3, FileText, ImageIcon, KeySquare, MessageSquare, Paperclip, Trash2 } from 'lucide-react'
import { Abas, AreaTexto, Aviso, Botao, Campo, Cartao, Combobox, Modal, Pagina, Rotulado, Selecao, Vazio } from '../componentes/ui'
import { BadgeOS, BadgeReserva, BadgeSla, BadgeVeiculo, HistoricoItem, PlacaChip } from '../componentes/dominio'
import { useConflito } from '../componentes/dominio/conflito'
import { useDerivados, usePermissoes } from '../estado/derivados'
import { useSessao } from '../estado/sessao'
import { avisar } from '../estado/notificacoes'
import { derivarOS } from '../lib/calculos'
import { mensagemDeErro } from '../lib/dados/base'
import { NOMES_STATUS_OS, NOMES_TIPO_OS, TIPOS_OS, type OrdemServico, type StatusOS, type TipoOS } from '../lib/esquemas'
import { formatarCentavos, formatarDataHora, formatarHoras, formatarKm, paraCentavos } from '../lib/regras/formatos'
import { inputLocalParaIso, isoParaInputLocal } from '../lib/regras/datas'
import { normalizarPlaca, placaValida } from '../lib/regras/placa'
import { adicionarAnexo, atualizarOS, comentarOS, criarReserva, devolverReserva, entregarReserva, cancelarReserva, lerAnexo, removerAnexo } from '../lib/servicos/operacoes'
import { ModalStatusOS, PROXIMOS_STATUS } from './OSComponentes'

type Aba = 'dados' | 'historico'

export default function OSDetalhe() {
  const { numero = '' } = useParams()
  const { ctx, porPlaca } = useDerivados()
  const permissoes = usePermissoes()
  const navegar = useNavigate()
  const [aba, setAba] = useState<Aba>('dados')
  const [mudar, setMudar] = useState<StatusOS | null>(null)
  const [editar, setEditar] = useState(false)
  const registro = ctx.ordens.find((o) => o.dados.numero === numero)

  if (!registro) {
    return (
      <Pagina titulo="OS não encontrada">
        <Cartao>
          <Vazio titulo={`A ${numero} não existe.`} acao={<Link to="/manutencoes" className="text-primaria hover:underline">Voltar</Link>} />
        </Cartao>
      </Pagina>
    )
  }
  const o = derivarOS(registro, ctx)
  const d = registro.dados
  const veiculo = porPlaca.get(d.veiculo_placa)
  const pode = permissoes.editarOS(veiculo?.registro.dados.fiscal_usuario_id ?? d.fiscal_usuario_id)
  const proximos = PROXIMOS_STATUS[d.status]

  return (
    <Pagina
      titulo={numero}
      subtitulo={
        <span className="flex flex-wrap items-center gap-2">
          <PlacaChip placa={d.veiculo_placa} />
          <span>{NOMES_TIPO_OS[d.tipo]}</span>
          <BadgeOS status={d.status} />
          <BadgeSla sla={o.sla} />
          {o.horas !== null && <span className="num">{formatarHoras(o.horas)} na oficina</span>}
        </span>
      }
      acoes={
        <>
          <Botao variante="fantasma" icone={<ArrowLeft className="size-4" aria-hidden />} onClick={() => navegar(-1)}>
            Voltar
          </Botao>
          {pode && d.status !== 'concluida' && d.status !== 'cancelada' && (
            <Botao icone={<Edit3 className="size-4" aria-hidden />} onClick={() => setEditar(true)}>
              Editar
            </Botao>
          )}
          {pode &&
            proximos.map((s) => (
              <Botao key={s} variante={s === 'concluida' ? 'primario' : s === 'cancelada' ? 'fantasma' : 'secundario'} onClick={() => setMudar(s)}>
                {s === 'concluida' ? 'Concluir' : s === 'cancelada' ? 'Cancelar OS' : NOMES_STATUS_OS[s]}
              </Botao>
            ))}
        </>
      }
    >
      <Abas<Aba>
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { id: 'dados', rotulo: 'Dados' },
          { id: 'historico', rotulo: 'Histórico' },
        ]}
      />
      {aba === 'dados' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Cartao titulo="Ordem de serviço" className="lg:col-span-2">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Rotulado rotulo="Veículo">
                <span className="flex items-center gap-2">
                  <PlacaChip placa={d.veiculo_placa} /> {veiculo && <BadgeVeiculo status={veiculo.registro.dados.status} />}
                </span>
              </Rotulado>
              <Rotulado rotulo="Oficina">{ctx.nome('oficinas', d.oficina_id)}</Rotulado>
              <Rotulado rotulo="Pacote">{ctx.nome('pacotes', d.pacote_id)}</Rotulado>
              <Rotulado rotulo="Entrada">{formatarDataHora(d.data_entrada)}</Rotulado>
              <Rotulado rotulo="Prazo do SLA (96h)">{o.prazo ? formatarDataHora(o.prazo.toISOString()) : '—'}</Rotulado>
              <Rotulado rotulo="Saída">{formatarDataHora(d.data_saida)}</Rotulado>
              {d.data_agendada && <Rotulado rotulo="Agendada para">{formatarDataHora(d.data_agendada)}</Rotulado>}
              <Rotulado rotulo="KM na entrada">{formatarKm(d.km_entrada)}</Rotulado>
              <Rotulado rotulo="Locadora">{ctx.nome('locadoras', d.locadora_id)}</Rotulado>
              <Rotulado rotulo="Fiscal">{ctx.nomeUsuario(d.fiscal_usuario_id)}</Rotulado>
              <Rotulado rotulo="Responsável pela ação">{d.responsavel_acao === 'vale' ? 'Vale' : d.responsavel_acao === 'locadora' ? 'Locadora' : '—'}</Rotulado>
              <Rotulado rotulo="Custo reembolsável">{formatarCentavos(d.custo_reembolsavel_centavos)}</Rotulado>
            </dl>
            <h3 className="mb-1 mt-5 text-sm font-semibold">Descrição</h3>
            <p className="whitespace-pre-wrap text-sm">{d.descricao}</p>
            {d.observacoes && (
              <>
                <h3 className="mb-1 mt-4 text-sm font-semibold">Observações</h3>
                <p className="whitespace-pre-wrap text-sm text-texto-2">{d.observacoes}</p>
              </>
            )}
          </Cartao>
          <BlocoReserva os={d} pode={pode} />
          <BlocoAnexos os={d} pode={pode} />
          <BlocoComentarios numero={numero} pode={pode} />
        </div>
      ) : (
        <Cartao titulo="Histórico da OS">
          <HistoricoItem entidade="manutencao" id={numero} />
        </Cartao>
      )}
      {mudar && <ModalStatusOS numero={numero} novoStatus={mudar} aoFechar={() => setMudar(null)} />}
      {editar && <ModalEditarOS os={d} eventoId={registro.meta.ultimo_evento_id} aoFechar={() => setEditar(false)} />}
    </Pagina>
  )
}

function ModalEditarOS({ os, eventoId, aoFechar }: { os: OrdemServico; eventoId: string; aoFechar: () => void }) {
  const base = useSessao((s) => s.base)
  const { ctx } = useDerivados()
  const [f, setF] = useState(os)
  const [custo, setCusto] = useState(os.custo_reembolsavel_centavos !== null ? (os.custo_reembolsavel_centavos / 100).toFixed(2).replace('.', ',') : '')
  const [entrada, setEntrada] = useState(isoParaInputLocal(os.data_entrada))
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const conflito = useConflito()

  useEffect(() => {
    if (!base) return
    void base.adquirirTrava('manutencao', os.numero).catch(() => undefined)
    return () => void base.liberarTrava('manutencao', os.numero).catch(() => undefined)
  }, [base, os.numero])

  const salvar = async (forcar = false) => {
    if (!base) return
    const final: OrdemServico = { ...f, custo_reembolsavel_centavos: paraCentavos(custo), data_entrada: os.data_entrada ? inputLocalParaIso(entrada) : null }
    if (final.descricao.trim().length < 5) {
      setErro('Descreva o problema (mínimo 5 caracteres)')
      return
    }
    setOcupado(true)
    try {
      await atualizarOS(base, final, forcar ? base.ordens.get(os.numero)!.meta.ultimo_evento_id : eventoId, forcar ? 'Resolução de conflito' : '', forcar)
      avisar.sucesso('OS atualizada')
      aoFechar()
    } catch (e) {
      if (!conflito.tratar(e, final as unknown as Record<string, unknown>, () => salvar(true), aoFechar)) setErro(mensagemDeErro(e))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <>
      <Modal
        aberto
        aoFechar={aoFechar}
        titulo={`Editar ${os.numero}`}
        largura="lg"
        rodape={
          <>
            <Botao onClick={aoFechar}>Cancelar</Botao>
            <Botao variante="primario" carregando={ocupado} onClick={() => void salvar()}>
              Salvar
            </Botao>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {erro && (
            <div className="sm:col-span-2">
              <Aviso tom="perigo">{erro}</Aviso>
            </div>
          )}
          <Selecao rotulo="Tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoOS })} opcoes={TIPOS_OS.map((t) => ({ valor: t, rotulo: NOMES_TIPO_OS[t] }))} />
          <Combobox rotulo="Oficina" opcoes={ctx.cadastros.oficinas.filter((x) => x.ativo || x.id === f.oficina_id).map((x) => ({ valor: x.id, rotulo: x.nome }))} valor={f.oficina_id} aoMudar={(v) => setF({ ...f, oficina_id: v })} />
          <AreaTexto rotulo="Descrição" className="sm:col-span-2" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} obrigatorio maxLength={5000} />
          {os.data_entrada && <Campo rotulo="Entrada (corrigir)" type="datetime-local" value={entrada} onChange={(e) => setEntrada(e.target.value)} />}
          <Selecao rotulo="Pacote" value={f.pacote_id ?? ''} onChange={(e) => setF({ ...f, pacote_id: e.target.value || null })} vazio="—" opcoes={ctx.cadastros.pacotes.map((p) => ({ valor: p.id, rotulo: p.nome }))} />
          <Campo rotulo="KM na entrada" type="number" min={0} value={f.km_entrada ?? ''} onChange={(e) => setF({ ...f, km_entrada: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) })} />
          <Campo rotulo="Custo reembolsável (R$)" inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} placeholder="0,00" />
          <Selecao
            rotulo="Responsável pela ação"
            value={f.responsavel_acao ?? ''}
            onChange={(e) => setF({ ...f, responsavel_acao: (e.target.value || null) as OrdemServico['responsavel_acao'] })}
            vazio="—"
            opcoes={[
              { valor: 'locadora', rotulo: 'Locadora' },
              { valor: 'vale', rotulo: 'Vale' },
            ]}
          />
          <AreaTexto rotulo="Observações" className="sm:col-span-2" value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} maxLength={5000} />
        </div>
      </Modal>
      {conflito.modal}
    </>
  )
}

function BlocoReserva({ os, pode }: { os: OrdemServico; pode: boolean }) {
  const { ctx } = useDerivados()
  const base = useSessao((s) => s.base)
  const [modal, setModal] = useState<'nova' | 'entregar' | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)
  const reservas = ctx.reservas.filter((r) => r.dados.os_numero === os.numero).sort((a, b) => b.dados.numero.localeCompare(a.dados.numero))
  const temAtivaOuAguardando = reservas.some((r) => r.dados.status === 'ativa' || r.dados.status === 'aguardando')
  const aberta = os.status === 'em_andamento' || os.status === 'aguardando_peca' || os.status === 'agendada'

  const acao = async (fn: () => Promise<void>, ok: string) => {
    try {
      await fn()
      avisar.sucesso(ok)
    } catch (e) {
      avisar.erro(mensagemDeErro(e))
    }
  }

  return (
    <Cartao
      titulo={
        <span className="inline-flex items-center gap-2">
          <KeySquare className="size-4" aria-hidden /> Veículo reserva
        </span>
      }
      acoes={pode && aberta && !temAtivaOuAguardando ? <Botao tamanho="sm" onClick={() => setModal('nova')}>Vincular reserva</Botao> : undefined}
    >
      {reservas.length === 0 ? (
        <p className="text-sm text-texto-2">{aberta ? 'Sem reserva. O usuário está sem carro.' : 'Nenhuma reserva nesta OS.'}</p>
      ) : (
        <ul className="space-y-3">
          {reservas.map((r) => (
            <li key={r.dados.numero} className="rounded-campo border border-borda p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm">{r.dados.numero}</span>
                <BadgeReserva status={r.dados.status} />
              </div>
              <p className="mt-1 text-sm">
                {r.dados.veiculo_reserva_placa ? <PlacaChip placa={r.dados.veiculo_reserva_placa} /> : r.dados.placa_externa ? <PlacaChip placa={r.dados.placa_externa} link={false} /> : 'Placa a definir'}{' '}
                <span className="text-texto-2">{r.dados.modelo}</span>
              </p>
              <p className="mt-1 text-xs text-texto-2">
                Entrega {formatarDataHora(r.dados.data_entrega)} · Devolução {formatarDataHora(r.dados.data_devolucao)}
              </p>
              {pode && base && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {r.dados.status === 'aguardando' && (
                    <Botao
                      tamanho="sm"
                      variante="primario"
                      onClick={() => {
                        setAlvo(r.dados.numero)
                        setModal('entregar')
                      }}
                    >
                      Registrar entrega
                    </Botao>
                  )}
                  {r.dados.status === 'ativa' && (
                    <Botao tamanho="sm" variante="primario" onClick={() => void acao(() => devolverReserva(base, r.dados.numero, new Date().toISOString()), 'Devolução registrada')}>
                      Registrar devolução agora
                    </Botao>
                  )}
                  {(r.dados.status === 'aguardando' || r.dados.status === 'ativa') && (
                    <Botao tamanho="sm" variante="fantasma" onClick={() => void acao(() => cancelarReserva(base, r.dados.numero, 'Cancelada pelo usuário'), 'Reserva cancelada')}>
                      Cancelar
                    </Botao>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {modal && <ModalReserva os={os} numeroReserva={modal === 'entregar' ? alvo : null} aoFechar={() => setModal(null)} />}
    </Cartao>
  )
}

export function ModalReserva({ os, numeroReserva, aoFechar }: { os: OrdemServico; numeroReserva: string | null; aoFechar: () => void }) {
  const base = useSessao((s) => s.base)
  const { ctx } = useDerivados()
  const [origem, setOrigem] = useState<'frota' | 'externa'>('frota')
  const [placaFrota, setPlacaFrota] = useState<string | null>(null)
  const [placaExterna, setPlacaExterna] = useState('')
  const [modelo, setModelo] = useState('')
  const [jaEntregue, setJaEntregue] = useState(true)
  const [quando, setQuando] = useState(isoParaInputLocal(new Date().toISOString()))
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const emUso = new Set(ctx.reservas.filter((r) => r.dados.status === 'ativa' && r.dados.veiculo_reserva_placa).map((r) => r.dados.veiculo_reserva_placa!))
  const disponiveis = ctx.veiculos
    .filter((v) => v.dados.placa !== os.veiculo_placa && v.dados.status !== 'desmobilizado' && v.dados.status !== 'em_manutencao' && !emUso.has(v.dados.placa))
    .sort((a, b) => (a.dados.status === 'reserva' ? -1 : 0) - (b.dados.status === 'reserva' ? -1 : 0))
    .map((v) => ({ valor: v.dados.placa, rotulo: v.dados.placa, detalhe: `${ctx.nome('modelos', v.dados.modelo_id)}${v.dados.status === 'reserva' ? ' · RESERVA' : ''}` }))

  const salvar = async () => {
    if (!base) return
    setErro(null)
    const externa = normalizarPlaca(placaExterna)
    if (jaEntregue || numeroReserva) {
      if (origem === 'frota' && !placaFrota) return setErro('Escolha o veículo reserva')
      if (origem === 'externa' && !placaValida(externa)) return setErro('Placa externa inválida')
    }
    const iso = inputLocalParaIso(quando)
    if ((jaEntregue || numeroReserva) && !iso) return setErro('Informe a data de entrega')
    setOcupado(true)
    try {
      if (numeroReserva) {
        await entregarReserva(base, numeroReserva, { veiculo_reserva_placa: origem === 'frota' ? placaFrota : null, placa_externa: origem === 'externa' ? externa : null, modelo, data_entrega: iso! })
      } else {
        await criarReserva(base, {
          os_numero: os.numero,
          veiculo_reserva_placa: origem === 'frota' ? placaFrota : null,
          placa_externa: origem === 'externa' && externa ? externa : null,
          modelo,
          status: jaEntregue ? 'ativa' : 'aguardando',
          data_entrega: jaEntregue ? iso : null,
        })
      }
      avisar.sucesso(numeroReserva ? 'Entrega registrada' : 'Reserva vinculada')
      aoFechar()
    } catch (e) {
      setErro(mensagemDeErro(e))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={numeroReserva ? `Entregar ${numeroReserva}` : `Reserva para ${os.numero}`}
      largura="sm"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" carregando={ocupado} onClick={() => void salvar()}>
            Salvar
          </Botao>
        </>
      }
    >
      <div className="space-y-3">
        {erro && <Aviso tom="perigo">{erro}</Aviso>}
        <fieldset className="flex gap-4 text-sm">
          <legend className="mb-1 text-[13px] font-medium">Origem do veículo</legend>
          <label className="inline-flex min-h-10 items-center gap-2">
            <input type="radio" name="origem" checked={origem === 'frota'} onChange={() => setOrigem('frota')} /> Da frota
          </label>
          <label className="inline-flex min-h-10 items-center gap-2">
            <input type="radio" name="origem" checked={origem === 'externa'} onChange={() => setOrigem('externa')} /> Enviado pela locadora
          </label>
        </fieldset>
        {origem === 'frota' ? (
          <Combobox rotulo="Veículo reserva" opcoes={disponiveis} valor={placaFrota} aoMudar={setPlacaFrota} descricao="Veículos com status Reserva aparecem primeiro" />
        ) : (
          <>
            <Campo rotulo="Placa" value={placaExterna} onChange={(e) => setPlacaExterna(normalizarPlaca(e.target.value).slice(0, 7))} className="font-mono" />
            <Campo rotulo="Modelo" value={modelo} onChange={(e) => setModelo(e.target.value)} />
          </>
        )}
        {!numeroReserva && (
          <label className="inline-flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={jaEntregue} onChange={(e) => setJaEntregue(e.target.checked)} />
            Já foi entregue ao usuário
          </label>
        )}
        {(jaEntregue || numeroReserva) && <Campo rotulo="Data e hora da entrega" type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />}
      </div>
    </Modal>
  )
}

function BlocoAnexos({ os, pode }: { os: OrdemServico; pode: boolean }) {
  const base = useSessao((s) => s.base)
  const entrada = useRef<HTMLInputElement>(null)
  const [enviando, setEnviando] = useState(false)
  const [previa, setPrevia] = useState<{ url: string; tipo: string; nome: string } | null>(null)
  useEffect(() => () => {
    if (previa) URL.revokeObjectURL(previa.url)
  }, [previa])
  const abrir = async (arquivo: string, tipo: string, nome: string) => {
    if (!base) return
    const bytes = await lerAnexo(base, os.numero, arquivo)
    if (!bytes) return avisar.erro('Arquivo não encontrado na pasta (talvez ainda sincronizando)')
    setPrevia({ url: URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: tipo })), tipo, nome })
  }
  return (
    <Cartao
      titulo={
        <span className="inline-flex items-center gap-2">
          <Paperclip className="size-4" aria-hidden /> Anexos
        </span>
      }
      acoes={
        pode ? (
          <>
            <Botao tamanho="sm" carregando={enviando} onClick={() => entrada.current?.click()}>
              Adicionar
            </Botao>
            <input
              ref={entrada}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              multiple
              onChange={async (e) => {
                const arquivos = [...(e.target.files ?? [])]
                e.target.value = ''
                if (!base) return
                setEnviando(true)
                for (const a of arquivos) {
                  try {
                    await adicionarAnexo(base, os.numero, a.name, new Uint8Array(await a.arrayBuffer()))
                    avisar.sucesso(`${a.name} anexado`)
                  } catch (err) {
                    avisar.erro(`${a.name}: ${mensagemDeErro(err)}`)
                  }
                }
                setEnviando(false)
              }}
            />
          </>
        ) : undefined
      }
    >
      {os.anexos.length === 0 ? (
        <p className="text-sm text-texto-2">Nenhum anexo. PDF, JPG, PNG ou WEBP até 10 MB.</p>
      ) : (
        <ul className="space-y-2">
          {os.anexos.map((a) => (
            <li key={a.arquivo} className="flex items-center gap-2 text-sm">
              {a.tipo === 'application/pdf' ? <FileText className="size-4 text-texto-2" aria-hidden /> : <ImageIcon className="size-4 text-texto-2" aria-hidden />}
              <button type="button" className="flex-1 truncate text-left text-primaria hover:underline" onClick={() => void abrir(a.arquivo, a.tipo, a.nome_original)}>
                {a.nome_original}
              </button>
              <span className="text-xs text-texto-2">{Math.round(a.tamanho / 1024)} KB</span>
              {pode && base && (
                <button
                  type="button"
                  aria-label={`Remover ${a.nome_original}`}
                  className="rounded p-1 text-texto-2 hover:text-perigo"
                  onClick={async () => {
                    try {
                      await removerAnexo(base, os.numero, a.arquivo)
                      avisar.sucesso('Anexo removido (guardado em _removidos)')
                    } catch (e) {
                      avisar.erro(mensagemDeErro(e))
                    }
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {previa && (
        <Modal aberto aoFechar={() => setPrevia(null)} titulo={previa.nome} largura="xl">
          {previa.tipo === 'application/pdf' ? <iframe title={previa.nome} src={previa.url} className="h-[70vh] w-full rounded" /> : <img src={previa.url} alt={previa.nome} className="mx-auto max-h-[70vh]" />}
        </Modal>
      )}
    </Cartao>
  )
}

function BlocoComentarios({ numero, pode }: { numero: string; pode: boolean }) {
  const base = useSessao((s) => s.base)
  const versao = useSessao((s) => s.versao)
  const [comentarios, setComentarios] = useState<{ id: string; por: string; em: string; texto: string }[]>([])
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (!base) return
    void base.lerHistorico('manutencao', numero).then((ev) => setComentarios(ev.filter((e) => e.acao === 'comentario').map((e) => ({ id: e.id, por: e.por.nome, em: e.em, texto: e.motivo }))))
  }, [base, numero, versao])
  return (
    <Cartao
      titulo={
        <span className="inline-flex items-center gap-2">
          <MessageSquare className="size-4" aria-hidden /> Comentários
        </span>
      }
      className="lg:col-span-2"
    >
      {pode && (
        <form
          className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!base) return
            setOcupado(true)
            try {
              await comentarOS(base, numero, texto)
              setTexto('')
            } catch (err) {
              avisar.erro(mensagemDeErro(err))
            } finally {
              setOcupado(false)
            }
          }}
        >
          <AreaTexto rotulo="Novo comentário" className="flex-1" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} rows={2} />
          <Botao type="submit" variante="primario" carregando={ocupado} disabled={texto.trim().length < 2}>
            Comentar
          </Botao>
        </form>
      )}
      {comentarios.length === 0 ? (
        <p className="text-sm text-texto-2">Nenhum comentário.</p>
      ) : (
        <ul className="space-y-3">
          {comentarios.map((c) => (
            <li key={c.id} className="rounded-campo bg-superficie-2 p-3">
              <p className="text-xs text-texto-2">
                <strong className="text-texto">{c.por}</strong> · {formatarDataHora(c.em)}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{c.texto}</p>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  )
}
