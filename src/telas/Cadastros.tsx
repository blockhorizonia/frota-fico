import { useEffect, useMemo, useState } from 'react'
import { Database, GitMerge, Plus } from 'lucide-react'
import { Abas, Aviso, Badge, Botao, Campo, Caixa, Cartao, Modal, Pagina, Selecao, Vazio } from '../componentes/ui'
import { Tabela } from '../componentes/ui/tabela'
import { DiffEvento, NOMES_ACAO } from '../componentes/dominio'
import { useSessao } from '../estado/sessao'
import { usePermissoes } from '../estado/derivados'
import { avisar } from '../estado/notificacoes'
import { mensagemDeErro } from '../lib/dados/base'
import { NOMES_CADASTRO, TIPOS_CADASTRO, type Evento, type ItemCadastro, type TipoCadastro } from '../lib/esquemas'
import { mesclarCadastro, novoIdCadastro, salvarItemCadastro, usosDoCadastro } from '../lib/servicos/cadastros'
import { formatarDataHora, formatarKm } from '../lib/regras/formatos'

export default function Cadastros() {
  const [tipo, setTipo] = useState<TipoCadastro>('oficinas')
  return (
    <Pagina titulo="Cadastros" subtitulo="Listas usadas no sistema. Nada é texto livre: corrija aqui e vale para todos.">
      <Abas<TipoCadastro> ativa={tipo} aoMudar={setTipo} abas={TIPOS_CADASTRO.map((t) => ({ id: t, rotulo: NOMES_CADASTRO[t] }))} />
      <ListaCadastro key={tipo} tipo={tipo} />
    </Pagina>
  )
}

function ListaCadastro({ tipo }: { tipo: TipoCadastro }) {
  const base = useSessao((s) => s.base)
  useSessao((s) => s.versao)
  const permissoes = usePermissoes()
  const [editando, setEditando] = useState<ItemCadastro | null>(null)
  const [mesclar, setMesclar] = useState(false)
  const [busca, setBusca] = useState('')
  const [verHistorico, setVerHistorico] = useState(false)
  if (!base) return null
  const itens = base.cadastros[tipo].itens.filter((i) => !busca || i.nome.toLowerCase().includes(busca.toLowerCase()))
  const extras = (i: ItemCadastro) =>
    tipo === 'modelos' ? `Preventiva a cada ${formatarKm(i.intervalo_preventiva_km ?? 10000)}` : tipo === 'oficinas' ? (i.cidade ?? '') : tipo === 'locadoras' ? (i.contato_nome ?? '') : tipo === 'tipos-cartao' ? (i.descricao ?? '') : tipo === 'bases' ? (i.uf ?? '') : ''
  return (
    <Cartao
      acoes={
        <>
          <Botao onClick={() => setVerHistorico(true)}>Histórico</Botao>
          {permissoes.editarCadastros && (
            <>
              <Botao icone={<GitMerge className="size-4" aria-hidden />} onClick={() => setMesclar(true)} disabled={base.cadastros[tipo].itens.length < 2}>
                Mesclar duplicados
              </Botao>
              <Botao variante="primario" icone={<Plus className="size-4" aria-hidden />} onClick={() => setEditando({ id: '', nome: '', ativo: true })}>
                Novo
              </Botao>
            </>
          )}
        </>
      }
    >
      <div className="mb-4 max-w-xs">
        <Campo rotulo="Buscar" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <Tabela
        legenda={NOMES_CADASTRO[tipo]}
        linhas={itens}
        chave={(i) => i.id}
        aoClicar={permissoes.editarCadastros ? (i) => setEditando(i) : undefined}
        ordemInicial={{ coluna: 'nome', direcao: 'asc' }}
        vazio={<Vazio titulo="Nenhum item" icone={<Database className="size-8" />} />}
        colunas={[
          { id: 'nome', titulo: 'Nome', valor: (i) => i.nome, render: (i) => <span className="inline-flex items-center gap-2">{i.cor_hex && <span className="size-3 rounded-full" style={{ background: i.cor_hex }} aria-hidden />}{i.nome}</span>, noCartao: true },
          { id: 'extra', titulo: 'Detalhe', valor: (i) => extras(i) || null },
          { id: 'usos', titulo: 'Em uso', valor: (i) => usosDoCadastro(base, tipo, i.id), alinhar: 'direita', noCartao: true },
          { id: 'ativo', titulo: 'Situação', valor: (i) => (i.ativo ? 1 : 0), render: (i) => (i.ativo ? <Badge tom="ok">Ativo</Badge> : <Badge>Inativo</Badge>), noCartao: true },
        ]}
      />
      {editando && <ModalItem tipo={tipo} item={editando} aoFechar={() => setEditando(null)} />}
      {mesclar && <ModalMesclar tipo={tipo} aoFechar={() => setMesclar(false)} />}
      {verHistorico && <ModalHistoricoCadastro tipo={tipo} aoFechar={() => setVerHistorico(false)} />}
    </Cartao>
  )
}

function ModalItem({ tipo, item, aoFechar }: { tipo: TipoCadastro; item: ItemCadastro; aoFechar: () => void }) {
  const base = useSessao((s) => s.base)
  const [f, setF] = useState<ItemCadastro>(item)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  if (!base) return null
  const novo = !item.id
  const usos = novo ? 0 : usosDoCadastro(base, tipo, item.id)
  const texto = (k: keyof ItemCadastro, rotulo: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <Campo rotulo={rotulo} value={(f[k] as string | undefined) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} />
  )
  const salvar = async () => {
    if (f.nome.trim().length < 1) return setErro('Informe o nome')
    setOcupado(true)
    try {
      await salvarItemCadastro(base, tipo, { ...f, nome: f.nome.trim(), id: f.id || novoIdCadastro(base, tipo, f.nome) })
      avisar.sucesso('Salvo')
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
      titulo={novo ? `Novo em ${NOMES_CADASTRO[tipo]}` : `Editar ${item.nome}`}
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
        <Campo rotulo="Nome" obrigatorio value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus />
        {tipo === 'modelos' && (
          <Campo rotulo="Intervalo de preventiva (km)" type="number" min={1000} step={500} value={f.intervalo_preventiva_km ?? 10000} onChange={(e) => setF({ ...f, intervalo_preventiva_km: Math.max(1000, Math.round(Number(e.target.value))) })} />
        )}
        {tipo === 'oficinas' && (
          <>
            {texto('cidade', 'Cidade')}
            {texto('telefone', 'Telefone', { inputMode: 'tel' })}
          </>
        )}
        {tipo === 'locadoras' && (
          <>
            {texto('cnpj', 'CNPJ')}
            {texto('contato_nome', 'Contato')}
            {texto('contato_email', 'E-mail do contato', { type: 'email' })}
            {texto('contato_telefone', 'Telefone do contato', { inputMode: 'tel' })}
          </>
        )}
        {tipo === 'pessoas' && texto('email', 'E-mail corporativo (opcional)', { type: 'email' })}
        {tipo === 'bases' && texto('uf', 'UF', { maxLength: 2 })}
        {tipo === 'pacotes' && texto('codigo', 'Código')}
        {tipo === 'tipos-cartao' && (
          <>
            {texto('descricao', 'O que significa esta cor')}
            <Campo rotulo="Cor" type="color" value={f.cor_hex ?? '#2E4FA8'} onChange={(e) => setF({ ...f, cor_hex: e.target.value.toUpperCase() })} />
          </>
        )}
        <Caixa rotulo="Ativo (aparece nas listas de escolha)" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />
        {!novo && usos > 0 && <p className="text-xs text-texto-2">Usado em {usos} registro(s). Para remover um duplicado, use “Mesclar duplicados”.</p>}
      </div>
    </Modal>
  )
}

function ModalMesclar({ tipo, aoFechar }: { tipo: TipoCadastro; aoFechar: () => void }) {
  const base = useSessao((s) => s.base)
  const [origem, setOrigem] = useState('')
  const [destino, setDestino] = useState('')
  const [progresso, setProgresso] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const opcoes = useMemo(() => (base?.cadastros[tipo].itens ?? []).map((i) => ({ valor: i.id, rotulo: `${i.nome} (${base ? usosDoCadastro(base, tipo, i.id) : 0})` })).sort((a, b) => a.rotulo.localeCompare(b.rotulo)), [base, tipo])
  if (!base) return null
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Mesclar duplicados"
      largura="sm"
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao
            variante="primario"
            carregando={ocupado}
            disabled={!origem || !destino || origem === destino}
            onClick={async () => {
              setOcupado(true)
              try {
                const n = await mesclarCadastro(base, tipo, origem, destino, setProgresso)
                avisar.sucesso(`Mesclado. ${n} registro(s) atualizado(s).`)
                aoFechar()
              } catch (e) {
                avisar.erro(mensagemDeErro(e))
              } finally {
                setOcupado(false)
              }
            }}
          >
            Mesclar
          </Botao>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-texto-2">Todos os registros que usam o duplicado passam a usar o item correto. Cada alteração fica no histórico do registro.</p>
        <Selecao rotulo="Duplicado (será removido)" value={origem} onChange={(e) => setOrigem(e.target.value)} vazio="Escolha" opcoes={opcoes} />
        <Selecao rotulo="Manter este" value={destino} onChange={(e) => setDestino(e.target.value)} vazio="Escolha" opcoes={opcoes.filter((o) => o.valor !== origem)} />
        {ocupado && <p className="text-sm">Atualizando… {progresso} registro(s)</p>}
      </div>
    </Modal>
  )
}

function ModalHistoricoCadastro({ tipo, aoFechar }: { tipo: string; aoFechar: () => void }) {
  const base = useSessao((s) => s.base)
  const [eventos, setEventos] = useState<Evento[] | null>(null)
  useEffect(() => {
    void base?.lerHistoricoCadastro(tipo).then(setEventos)
  }, [base, tipo])
  return (
    <Modal aberto aoFechar={aoFechar} titulo={`Histórico de ${NOMES_CADASTRO[tipo as TipoCadastro] ?? tipo}`} largura="lg">
      {eventos === null ? (
        <p className="text-sm">Carregando…</p>
      ) : eventos.length === 0 ? (
        <Vazio titulo="Sem alterações registradas" />
      ) : (
        <ul className="divide-y divide-borda">
          {eventos.map((e) => (
            <li key={e.id} className="py-2">
              <p className="text-sm">
                <strong>{e.por.nome}</strong> · {NOMES_ACAO[e.acao] ?? e.acao} · <span className="text-texto-2">{formatarDataHora(e.em)}</span>
              </p>
              <p className="text-xs text-texto-2">{e.motivo}</p>
              <p className="text-xs text-texto-2">
                {Object.entries(e.depois ?? {})
                  .map(([id, v]) => (v === null ? `removido ${(e.antes?.[id] as ItemCadastro | undefined)?.nome ?? id}` : (v as ItemCadastro).nome ?? id))
                  .slice(0, 20)
                  .join(', ')}
              </p>
              {e.registro_id === 'configuracoes' && <DiffEvento evento={e} />}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
