import { useEffect, useMemo, useState } from 'react'
import { AreaTexto, Aviso, Botao, Caixa, Campo, Combobox, Modal, Selecao } from '../componentes/ui'
import { useConflito } from '../componentes/dominio/conflito'
import { useSessao } from '../estado/sessao'
import { useDerivados, usePermissoes } from '../estado/derivados'
import { avisar } from '../estado/notificacoes'
import { ErroValidacao, mensagemDeErro } from '../lib/dados/base'
import { NOMES_STATUS_OS, NOMES_TIPO_OS, TIPOS_OS, type StatusOS, type TipoOS } from '../lib/esquemas'
import { abrirOS, aplicarMudancaStatusOS, osAbertasDoVeiculo, type NovaOS } from '../lib/servicos/operacoes'
import { inputLocalParaIso, isoParaInputLocal } from '../lib/regras/datas'
import { formatarKm } from '../lib/regras/formatos'
import { NOMES_STATUS_VEICULO } from '../lib/esquemas'

/* ------------------------------------------------------------------ nova OS */

export function GavetaNovaOS({ aberto, placaInicial, aoFechar, aoCriar }: { aberto: boolean; placaInicial: string | null; aoFechar: () => void; aoCriar: (numero: string) => void }) {
  const base = useSessao((s) => s.base)
  const usuario = useSessao((s) => s.usuario)
  const { ctx, porPlaca } = useDerivados()
  const permissoes = usePermissoes()
  const vazio = (): NovaOS & { entradaLocal: string; agendadaLocal: string } => ({
    veiculo_placa: placaInicial ?? '',
    tipo: 'corretiva',
    descricao: '',
    oficina_id: null,
    pacote_id: null,
    status: 'em_andamento',
    data_agendada: null,
    data_entrada: null,
    km_entrada: null,
    responsavel_acao: 'locadora',
    observacoes: '',
    entradaLocal: isoParaInputLocal(new Date().toISOString()),
    agendadaLocal: '',
  })
  const [f, setF] = useState(vazio)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (aberto) {
      setF(vazio())
      setErros({})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, placaInicial])

  const opcoesPlaca = useMemo(
    () =>
      ctx.veiculos
        .filter((v) => v.dados.status !== 'desmobilizado' && permissoes.editarOS(v.dados.fiscal_usuario_id))
        .map((v) => ({ valor: v.dados.placa, rotulo: v.dados.placa, detalhe: `${ctx.nome('modelos', v.dados.modelo_id)} · ${ctx.nome('pessoas', v.dados.responsavel_direto_id)} · ${NOMES_STATUS_VEICULO[v.dados.status]}` }))
        .sort((a, b) => a.valor.localeCompare(b.valor)),
    [ctx, permissoes],
  )
  const derivado = f.veiculo_placa ? porPlaca.get(f.veiculo_placa) : undefined
  const veiculo = derivado?.registro.dados
  const jaAberta = base && f.veiculo_placa ? osAbertasDoVeiculo(base, f.veiculo_placa) : []
  const kmBaixo = f.km_entrada !== null && derivado?.kmAtual !== null && derivado?.kmAtual !== undefined && f.km_entrada < derivado.kmAtual - 500

  const salvar = async () => {
    if (!base) return
    const erros: Record<string, string> = {}
    if (!f.veiculo_placa) erros.veiculo_placa = 'Escolha a placa'
    if (f.descricao.trim().length < 5) erros.descricao = 'Descreva o problema (mínimo 5 caracteres)'
    if (f.status !== 'agendada' && !inputLocalParaIso(f.entradaLocal)) erros.data_entrada = 'Informe a data e hora de entrada'
    if (f.status === 'agendada' && !inputLocalParaIso(f.agendadaLocal)) erros.data_agendada = 'Informe a data agendada'
    setErros(erros)
    if (Object.keys(erros).length > 0) return
    setSalvando(true)
    try {
      const numero = await abrirOS(base, {
        ...f,
        descricao: f.descricao.trim(),
        data_entrada: f.status === 'agendada' ? null : inputLocalParaIso(f.entradaLocal),
        data_agendada: f.status === 'agendada' ? inputLocalParaIso(f.agendadaLocal) : null,
      })
      avisar.sucesso(`${numero} aberta`)
      aoCriar(numero)
    } catch (e) {
      if (e instanceof ErroValidacao) setErros(e.campos)
      avisar.erro(mensagemDeErro(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      lateral
      titulo="Nova ordem de serviço"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" carregando={salvando} onClick={() => void salvar()}>
            Abrir OS
          </Botao>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        {usuario?.perfil === 'fiscal' && <Aviso>Como fiscal, você só pode abrir OS dos veículos da sua carteira.</Aviso>}
        <Combobox rotulo="Placa" obrigatorio opcoes={opcoesPlaca} valor={f.veiculo_placa || null} aoMudar={(v) => setF({ ...f, veiculo_placa: v ?? '', km_entrada: v ? (porPlaca.get(v)?.kmAtual ?? null) : null })} erro={erros.veiculo_placa} placeholder="Digite a placa" />
        {veiculo && (
          <div className="grid grid-cols-2 gap-2 rounded-cartao bg-superficie-2 p-3 text-xs">
            <span>
              Locadora: <strong>{ctx.nome('locadoras', veiculo.locadora_id)}</strong>
            </span>
            <span>
              Fiscal: <strong>{ctx.nomeUsuario(veiculo.fiscal_usuario_id)}</strong>
            </span>
            <span>
              Responsável: <strong>{ctx.nome('pessoas', veiculo.responsavel_direto_id)}</strong>
            </span>
            <span>
              KM atual: <strong>{formatarKm(derivado?.kmAtual)}</strong>
            </span>
          </div>
        )}
        {jaAberta.length > 0 && (
          <Aviso tom="alerta">
            Este veículo já tem OS aberta: <a className="font-semibold underline" href={`#/manutencoes/${jaAberta[0]!.dados.numero}`}>{jaAberta[0]!.dados.numero}</a>. Confirme se é um problema diferente.
          </Aviso>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Selecao rotulo="Tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoOS })} opcoes={TIPOS_OS.map((t) => ({ valor: t, rotulo: NOMES_TIPO_OS[t] }))} />
          <Selecao
            rotulo="Situação"
            value={f.status}
            onChange={(e) => setF({ ...f, status: e.target.value as NovaOS['status'] })}
            opcoes={[
              { valor: 'em_andamento', rotulo: 'Já está na oficina' },
              { valor: 'aguardando_peca', rotulo: 'Na oficina, aguardando peça' },
              { valor: 'agendada', rotulo: 'Agendada (ainda não entrou)' },
            ]}
          />
        </div>
        <AreaTexto rotulo="Descrição do problema" obrigatorio value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} erro={erros.descricao} maxLength={5000} placeholder="Use uma linha por item, se houver vários" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Combobox
            rotulo="Oficina"
            opcoes={ctx.cadastros.oficinas.filter((o) => o.ativo).map((o) => ({ valor: o.id, rotulo: o.nome, detalhe: o.cidade }))}
            valor={f.oficina_id}
            aoMudar={(v) => setF({ ...f, oficina_id: v })}
            descricao="Não achou? Cadastre em Cadastros → Oficinas."
          />
          <Selecao rotulo="Pacote (local de atuação)" value={f.pacote_id ?? ''} onChange={(e) => setF({ ...f, pacote_id: e.target.value || null })} vazio="Padrão do veículo" opcoes={ctx.cadastros.pacotes.filter((p) => p.ativo).map((p) => ({ valor: p.id, rotulo: p.nome }))} />
          {f.status === 'agendada' ? (
            <Campo rotulo="Data agendada" type="datetime-local" obrigatorio value={f.agendadaLocal} onChange={(e) => setF({ ...f, agendadaLocal: e.target.value })} erro={erros.data_agendada} />
          ) : (
            <Campo rotulo="Entrada na oficina" type="datetime-local" obrigatorio value={f.entradaLocal} onChange={(e) => setF({ ...f, entradaLocal: e.target.value })} erro={erros.data_entrada} />
          )}
          <Campo
            rotulo="KM na entrada"
            type="number"
            min={0}
            value={f.km_entrada ?? ''}
            onChange={(e) => setF({ ...f, km_entrada: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) })}
            ajuda={kmBaixo ? undefined : 'Preenchido com o KM atual do rastreador'}
            erro={kmBaixo ? `Menor que o KM atual (${formatarKm(derivado?.kmAtual)}). Confira.` : undefined}
          />
          <Selecao
            rotulo="Responsável pela ação"
            value={f.responsavel_acao ?? ''}
            onChange={(e) => setF({ ...f, responsavel_acao: (e.target.value || null) as NovaOS['responsavel_acao'] })}
            vazio="—"
            opcoes={[
              { valor: 'locadora', rotulo: 'Locadora' },
              { valor: 'vale', rotulo: 'Vale' },
            ]}
          />
        </div>
        <AreaTexto rotulo="Observações" value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} maxLength={5000} />
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  )
}

/* ------------------------------------------------------------------ mudança de status (R2) */

export function ModalStatusOS({ numero, novoStatus, aoFechar }: { numero: string; novoStatus: StatusOS | null; aoFechar: () => void }) {
  const base = useSessao((s) => s.base)
  const { porPlaca } = useDerivados()
  const registro = base?.ordens.get(numero)
  const [saida, setSaida] = useState(isoParaInputLocal(new Date().toISOString()))
  const [entrada, setEntrada] = useState('')
  const [km, setKm] = useState<number | null>(null)
  const [preventiva, setPreventiva] = useState(true)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const conflito = useConflito()

  useEffect(() => {
    if (!novoStatus || !registro) return
    setSaida(isoParaInputLocal(new Date().toISOString()))
    setEntrada(isoParaInputLocal(registro.dados.data_entrada ?? new Date().toISOString()))
    setKm(registro.dados.km_entrada ?? porPlaca.get(registro.dados.veiculo_placa)?.kmAtual ?? null)
    setPreventiva(true)
    setMotivo('')
    setErro(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [novoStatus, numero])

  if (!registro || !novoStatus) return null
  const os = registro.dados
  const ehPreventiva = os.tipo !== 'corretiva'
  const precisaEntrada = os.status === 'agendada' && (novoStatus === 'em_andamento' || novoStatus === 'aguardando_peca')

  const confirmar = async (forcar = false) => {
    if (!base) return
    setErro(null)
    if (novoStatus === 'cancelada' && motivo.trim().length < 3) {
      setErro('Informe o motivo do cancelamento')
      return
    }
    const extras: Parameters<typeof aplicarMudancaStatusOS>[3] = {}
    if (novoStatus === 'concluida') {
      const iso = inputLocalParaIso(saida)
      if (!iso) {
        setErro('Informe a data e hora de saída')
        return
      }
      if (os.data_entrada && iso < os.data_entrada) {
        setErro('A saída não pode ser antes da entrada')
        return
      }
      if (iso > new Date(Date.now() + 5 * 60_000).toISOString()) {
        setErro('A saída não pode estar no futuro')
        return
      }
      extras.data_saida = iso
      extras.km_entrada = km
      extras.registrarPreventiva = ehPreventiva && preventiva
    }
    if (precisaEntrada) extras.data_entrada = inputLocalParaIso(entrada)
    setOcupado(true)
    try {
      const atual = base.ordens.get(numero)!
      await aplicarMudancaStatusOS(base, numero, novoStatus, extras, motivo.trim() || `Status: ${NOMES_STATUS_OS[novoStatus]}`, forcar ? atual.meta.ultimo_evento_id : registro.meta.ultimo_evento_id)
      avisar.sucesso(`${numero}: ${NOMES_STATUS_OS[novoStatus]}`)
      aoFechar()
    } catch (e) {
      if (!conflito.tratar(e, { status: novoStatus }, () => confirmar(true), aoFechar)) setErro(mensagemDeErro(e))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <Modal
        aberto
        aoFechar={aoFechar}
        titulo={`${numero}: ${NOMES_STATUS_OS[os.status]} → ${NOMES_STATUS_OS[novoStatus]}`}
        largura="sm"
        rodape={
          <>
            <Botao onClick={aoFechar}>Voltar</Botao>
            <Botao variante={novoStatus === 'cancelada' ? 'perigo' : 'primario'} carregando={ocupado} onClick={() => void confirmar()}>
              Confirmar
            </Botao>
          </>
        }
      >
        <div className="space-y-3">
          {erro && <Aviso tom="perigo">{erro}</Aviso>}
          {precisaEntrada && <Campo rotulo="Entrada na oficina" type="datetime-local" value={entrada} onChange={(e) => setEntrada(e.target.value)} obrigatorio />}
          {novoStatus === 'concluida' && (
            <>
              <Campo rotulo="Saída da oficina" type="datetime-local" value={saida} onChange={(e) => setSaida(e.target.value)} obrigatorio />
              <Campo rotulo="KM do veículo" type="number" min={0} value={km ?? ''} onChange={(e) => setKm(e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))))} />
              {ehPreventiva && <Caixa rotulo="Registrar como última preventiva do veículo" checked={preventiva} onChange={(e) => setPreventiva(e.target.checked)} />}
              <p className="text-xs text-texto-2">Se não houver outra OS aberta, o veículo volta ao status anterior. Tudo fica no histórico da OS e do veículo.</p>
            </>
          )}
          <AreaTexto rotulo={novoStatus === 'cancelada' ? 'Motivo do cancelamento' : 'Comentário (opcional)'} value={motivo} onChange={(e) => setMotivo(e.target.value)} obrigatorio={novoStatus === 'cancelada'} maxLength={1000} />
        </div>
      </Modal>
      {conflito.modal}
    </>
  )
}

export const PROXIMOS_STATUS: Record<StatusOS, StatusOS[]> = {
  agendada: ['em_andamento', 'aguardando_peca', 'cancelada'],
  em_andamento: ['aguardando_peca', 'concluida', 'cancelada'],
  aguardando_peca: ['em_andamento', 'concluida', 'cancelada'],
  concluida: [],
  cancelada: [],
}
