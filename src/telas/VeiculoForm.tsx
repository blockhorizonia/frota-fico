import { useEffect, useMemo, useState } from 'react'
import { AreaTexto, Aviso, Botao, Caixa, Campo, Modal, Selecao } from '../componentes/ui'
import { useConflito } from '../componentes/dominio/conflito'
import { useSessao } from '../estado/sessao'
import { avisar } from '../estado/notificacoes'
import { ErroValidacao, mensagemDeErro } from '../lib/dados/base'
import { NOMES_STATUS_VEICULO, STATUS_VEICULO, type TipoCadastro, type Veiculo } from '../lib/esquemas'
import { atualizarVeiculo, criarVeiculo, veiculoVazio } from '../lib/servicos/operacoes'
import { normalizarPlaca } from '../lib/regras/placa'
import { paraCentavos } from '../lib/regras/formatos'

/** Formulário de veículo em seções (Identificação → Contrato → Lotação → Manutenção). */
export function FormVeiculo({ placa, aberto, aoFechar, aoSalvar }: { placa: string | null; aberto: boolean; aoFechar: () => void; aoSalvar?: (placa: string) => void }) {
  const base = useSessao((s) => s.base)
  const versao = useSessao((s) => s.versao)
  const registro = placa ? base?.veiculos.get(placa) : undefined
  const [dados, setDados] = useState<Veiculo>(() => registro?.dados ?? veiculoVazio(''))
  const [valorTexto, setValorTexto] = useState('')
  const [erros, setErros] = useState<Record<string, string>>({})
  const [salvando, setSalvando] = useState(false)
  const [trava, setTrava] = useState<string | null>(null)
  const [eventoCarregado, setEventoCarregado] = useState<string | null>(null)
  const conflito = useConflito()

  useEffect(() => {
    if (!aberto) return
    const atual = placa ? base?.veiculos.get(placa) : undefined
    setDados(atual?.dados ?? veiculoVazio(''))
    setValorTexto(atual?.dados.valor_mensal_centavos !== null && atual?.dados.valor_mensal_centavos !== undefined ? (atual.dados.valor_mensal_centavos / 100).toFixed(2).replace('.', ',') : '')
    setEventoCarregado(atual?.meta.ultimo_evento_id ?? null)
    setErros({})
    if (placa && base) {
      void base.verTrava('inventario', placa).then((t) => setTrava(t ? `${t.por.nome} está editando este veículo desde ${new Date(t.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.` : null))
      void base.adquirirTrava('inventario', placa).catch(() => undefined)
    }
    return () => {
      if (placa && base) void base.liberarTrava('inventario', placa).catch(() => undefined)
    }
    // recarrega só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, placa])

  const opcoes = useMemo(() => {
    const de = (tipo: TipoCadastro) =>
      (base?.cadastros[tipo].itens ?? []).filter((i) => i.ativo || Object.values(dados).includes(i.id)).map((i) => ({ valor: i.id, rotulo: i.nome })).sort((a, b) => a.rotulo.localeCompare(b.rotulo))
    return {
      projetos: de('projetos'),
      locadoras: de('locadoras'),
      gerencias: de('gerencias'),
      pessoas: de('pessoas'),
      categorias: de('categorias'),
      combustiveis: de('combustiveis'),
      modelos: de('modelos'),
      cartoes: de('tipos-cartao'),
      regionais: de('regionais'),
      bases: de('bases'),
      pacotes: (base?.cadastros.pacotes.itens ?? []).filter((p) => p.ativo),
      fiscais: (base?.usuarios ?? []).filter((u) => u.perfil === 'fiscal' && u.ativo).map((u) => ({ valor: u.id, rotulo: u.nome })),
    }
    // versao: cadastros mudaram
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, versao, dados.projeto_id])

  const campo = <K extends keyof Veiculo>(k: K, v: Veiculo[K]) => setDados((d) => ({ ...d, [k]: v }))
  const sel = (k: keyof Veiculo) => ({
    value: (dados[k] as string | null) ?? '',
    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => campo(k, (e.target.value || null) as never),
    erro: erros[k as string],
  })

  const salvar = async (forcar = false) => {
    if (!base) return
    const final: Veiculo = { ...dados, placa: normalizarPlaca(dados.placa), valor_mensal_centavos: paraCentavos(valorTexto) }
    setSalvando(true)
    setErros({})
    try {
      if (registro && placa) await atualizarVeiculo(base, final, forcar ? (base.veiculos.get(placa)?.meta.ultimo_evento_id ?? '') : (eventoCarregado ?? ''), forcar ? 'Resolução de conflito' : '', forcar)
      else await criarVeiculo(base, final)
      avisar.sucesso(registro ? 'Veículo atualizado' : 'Veículo cadastrado')
      aoSalvar?.(final.placa)
      aoFechar()
    } catch (e) {
      if (e instanceof ErroValidacao) setErros(e.campos)
      else if (
        !conflito.tratar(
          e,
          final as unknown as Record<string, unknown>,
          () => salvar(true),
          () => {
            const atual = placa ? base.veiculos.get(placa) : undefined
            if (atual) {
              setDados(atual.dados)
              setEventoCarregado(atual.meta.ultimo_evento_id)
            }
          },
        )
      )
        avisar.erro(mensagemDeErro(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <Modal
        aberto={aberto}
        aoFechar={aoFechar}
        titulo={registro ? `Editar ${placa}` : 'Novo veículo'}
        largura="xl"
        rodape={
          <>
            <Botao onClick={aoFechar}>Cancelar</Botao>
            <Botao variante="primario" carregando={salvando} onClick={() => void salvar()}>
              Salvar
            </Botao>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void salvar()
          }}
          className="space-y-6"
        >
          {trava && <Aviso tom="alerta">{trava} Se salvar mesmo assim, o sistema avisa caso haja conflito.</Aviso>}
          {Object.keys(erros).length > 0 && <Aviso tom="perigo">Corrija os campos destacados.</Aviso>}
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-primaria">1. Identificação</legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Campo
                rotulo="Placa"
                obrigatorio
                value={dados.placa}
                disabled={!!registro}
                onChange={(e) => campo('placa', normalizarPlaca(e.target.value).slice(0, 7))}
                erro={erros.placa}
                ajuda="Mercosul (ABC1D23) ou antiga (ABC1234)"
                className="font-mono"
                maxLength={8}
              />
              <Selecao rotulo="Status" value={dados.status} onChange={(e) => campo('status', e.target.value as Veiculo['status'])} opcoes={STATUS_VEICULO.map((s) => ({ valor: s, rotulo: NOMES_STATUS_VEICULO[s] }))} />
              <Selecao rotulo="Modelo" {...sel('modelo_id')} vazio="—" opcoes={opcoes.modelos} />
              <Selecao rotulo="Categoria" {...sel('categoria_id')} vazio="—" opcoes={opcoes.categorias} />
              <Selecao rotulo="Combustível" {...sel('combustivel_id')} vazio="—" opcoes={opcoes.combustiveis} />
              <Selecao rotulo="Tipo de cartão" {...sel('tipo_cartao_id')} vazio="—" opcoes={opcoes.cartoes} />
              <Selecao
                rotulo="Situação de reserva"
                value={dados.reserva_situacao ?? ''}
                onChange={(e) => campo('reserva_situacao', (e.target.value || null) as Veiculo['reserva_situacao'])}
                vazio="—"
                opcoes={[
                  { valor: 'veiculo_temporario', rotulo: 'Veículo temporário' },
                  { valor: 'reserva_indisponivel', rotulo: 'Reserva indisponível' },
                ]}
              />
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-primaria">2. Contrato</legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Selecao rotulo="Projeto" {...sel('projeto_id')} vazio="—" opcoes={opcoes.projetos} />
              <Selecao rotulo="Locadora" {...sel('locadora_id')} vazio="—" opcoes={opcoes.locadoras} />
              <Campo rotulo="Nº do contrato" value={dados.contrato_locadora_numero ?? ''} onChange={(e) => campo('contrato_locadora_numero', e.target.value || null)} />
              <Campo rotulo="Valor mensal (R$)" inputMode="decimal" value={valorTexto} onChange={(e) => setValorTexto(e.target.value)} erro={erros.valor_mensal_centavos} placeholder="0,00" />
              <Campo rotulo="Data de mobilização" type="date" value={dados.data_mobilizacao ?? ''} onChange={(e) => campo('data_mobilizacao', e.target.value || null)} erro={erros.data_mobilizacao} />
              <Campo rotulo="Data de desmobilização" type="date" value={dados.data_desmobilizacao ?? ''} onChange={(e) => campo('data_desmobilizacao', e.target.value || null)} erro={erros.data_desmobilizacao} />
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-primaria">3. Lotação</legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Selecao rotulo="Gerência" {...sel('gerencia_id')} vazio="—" opcoes={opcoes.gerencias} />
              <Selecao rotulo="Gerente geral" {...sel('gerente_geral_id')} vazio="—" opcoes={opcoes.pessoas} />
              <Selecao rotulo="Gerente direto" {...sel('gerente_direto_id')} vazio="—" opcoes={opcoes.pessoas} />
              <Selecao rotulo="Responsável direto" {...sel('responsavel_direto_id')} vazio="—" opcoes={opcoes.pessoas} />
              <Selecao rotulo="Fiscal" {...sel('fiscal_usuario_id')} vazio="Sem fiscal" opcoes={opcoes.fiscais} />
              <Selecao rotulo="Base" {...sel('base_id')} vazio="—" opcoes={opcoes.bases} />
              <Selecao rotulo="Regional" {...sel('regional_id')} vazio="—" opcoes={opcoes.regionais} disabled={dados.atende_todas_regionais} />
              <Caixa rotulo="Atende todas as regionais" checked={dados.atende_todas_regionais} onChange={(e) => campo('atende_todas_regionais', e.target.checked)} className="sm:mt-6" />
            </div>
            <div className="mt-3">
              <p className="mb-1 text-[13px] font-medium">Pacotes</p>
              <div className="flex flex-wrap gap-x-4">
                {opcoes.pacotes.map((p) => (
                  <Caixa
                    key={p.id}
                    rotulo={p.nome}
                    checked={dados.pacote_ids.includes(p.id)}
                    onChange={(e) => campo('pacote_ids', e.target.checked ? [...dados.pacote_ids, p.id] : dados.pacote_ids.filter((x) => x !== p.id))}
                  />
                ))}
              </div>
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-3 text-sm font-semibold text-primaria">4. Manutenção</legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Campo
                rotulo="KM da última preventiva"
                type="number"
                min={0}
                value={dados.km_ultima_preventiva ?? ''}
                onChange={(e) => campo('km_ultima_preventiva', e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))))}
                erro={erros.km_ultima_preventiva}
              />
              <Campo rotulo="Data da última preventiva" type="date" value={dados.data_ultima_preventiva ?? ''} onChange={(e) => campo('data_ultima_preventiva', e.target.value || null)} />
            </div>
            <AreaTexto className="mt-3" rotulo="Observações" value={dados.observacoes} onChange={(e) => campo('observacoes', e.target.value)} maxLength={5000} />
          </fieldset>
          <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        </form>
      </Modal>
      {conflito.modal}
    </>
  )
}
