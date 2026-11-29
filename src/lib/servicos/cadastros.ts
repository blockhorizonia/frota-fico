import type { BaseDados } from '../dados/base'
import type { ItemCadastro, OrdemServico, Reserva, TipoCadastro, Veiculo } from '../esquemas'
import { chaveTexto, slug } from '../regras/texto'

const CAMPOS_VEICULO: Partial<Record<TipoCadastro, (keyof Veiculo)[]>> = {
  projetos: ['projeto_id'],
  locadoras: ['locadora_id'],
  gerencias: ['gerencia_id'],
  pessoas: ['gerente_geral_id', 'gerente_direto_id', 'responsavel_direto_id'],
  categorias: ['categoria_id'],
  combustiveis: ['combustivel_id'],
  modelos: ['modelo_id'],
  'tipos-cartao': ['tipo_cartao_id'],
  regionais: ['regional_id'],
  bases: ['base_id'],
}
const CAMPOS_OS: Partial<Record<TipoCadastro, (keyof OrdemServico)[]>> = { oficinas: ['oficina_id'], pacotes: ['pacote_id'], locadoras: ['locadora_id'] }
const CAMPOS_RESERVA: Partial<Record<TipoCadastro, (keyof Reserva)[]>> = { pacotes: ['pacote_id'] }

/** Quantos itens usam este cadastro (para impedir exclusão e informar a mesclagem). */
export function usosDoCadastro(base: BaseDados, tipo: TipoCadastro, id: string): number {
  let n = 0
  for (const v of base.veiculos.values()) {
    if ((CAMPOS_VEICULO[tipo] ?? []).some((c) => v.dados[c] === id)) n += 1
    if (tipo === 'pacotes' && v.dados.pacote_ids.includes(id)) n += 1
  }
  for (const o of base.ordens.values()) if ((CAMPOS_OS[tipo] ?? []).some((c) => o.dados[c] === id)) n += 1
  for (const r of base.reservas.values()) if ((CAMPOS_RESERVA[tipo] ?? []).some((c) => r.dados[c] === id)) n += 1
  return n
}

export function novoIdCadastro(base: BaseDados, tipo: TipoCadastro, nome: string): string {
  const usados = new Set(base.cadastros[tipo].itens.map((i) => i.id))
  let id = slug(nome)
  let n = 2
  while (usados.has(id)) id = `${slug(nome).slice(0, 44)}-${n++}`
  return id
}

export async function salvarItemCadastro(base: BaseDados, tipo: TipoCadastro, item: ItemCadastro): Promise<void> {
  const arquivo = base.cadastros[tipo]
  const duplicado = arquivo.itens.find((i) => i.id !== item.id && chaveTexto(i.nome) === chaveTexto(item.nome))
  if (duplicado) throw new Error(`Já existe "${duplicado.nome}". Use mesclar se forem o mesmo.`)
  const existe = arquivo.itens.some((i) => i.id === item.id)
  const itens = existe ? arquivo.itens.map((i) => (i.id === item.id ? item : i)) : [...arquivo.itens, item]
  await base.salvarCadastro(tipo, itens, existe ? `Alterado: ${item.nome}` : `Criado: ${item.nome}`, arquivo.versao)
}

/**
 * Junta dois itens duplicados (ex.: "Oficina Sol" e "oficina sol"):
 * todos os registros que apontam para a origem passam a apontar para o destino
 * (um evento no histórico de cada item alterado) e a origem é removida.
 */
export async function mesclarCadastro(base: BaseDados, tipo: TipoCadastro, origemId: string, destinoId: string, progresso?: (n: number) => void): Promise<number> {
  if (origemId === destinoId) throw new Error('Escolha itens diferentes')
  const arquivo = base.cadastros[tipo]
  const origem = arquivo.itens.find((i) => i.id === origemId)
  const destino = arquivo.itens.find((i) => i.id === destinoId)
  if (!origem || !destino) throw new Error('Item não encontrado')
  const motivo = `Cadastro mesclado: "${origem.nome}" → "${destino.nome}"`
  let alterados = 0
  for (const v of [...base.veiculos.values()]) {
    const campos = CAMPOS_VEICULO[tipo] ?? []
    const novo: Veiculo = { ...v.dados }
    let mudou = false
    for (const c of campos) if (novo[c] === origemId) {
      ;(novo as Record<string, unknown>)[c] = destinoId
      mudou = true
    }
    if (tipo === 'pacotes' && novo.pacote_ids.includes(origemId)) {
      novo.pacote_ids = [...new Set(novo.pacote_ids.map((p) => (p === origemId ? destinoId : p)))]
      mudou = true
    }
    if (mudou) {
      await base.registrar('inventario', v.dados.placa, 'alterado', novo, { esperadoEventoId: v.meta.ultimo_evento_id, motivo })
      alterados += 1
      progresso?.(alterados)
    }
  }
  for (const o of [...base.ordens.values()]) {
    const campos = CAMPOS_OS[tipo] ?? []
    if (!campos.some((c) => o.dados[c] === origemId)) continue
    const novo: OrdemServico = { ...o.dados }
    for (const c of campos) if (novo[c] === origemId) (novo as Record<string, unknown>)[c] = destinoId
    await base.registrar('manutencao', o.dados.numero, 'alterada', novo, { esperadoEventoId: o.meta.ultimo_evento_id, motivo })
    alterados += 1
      progresso?.(alterados)
  }
  for (const r of [...base.reservas.values()]) {
    if (r.dados.pacote_id !== origemId || tipo !== 'pacotes') continue
    await base.registrar('reservas', r.dados.numero, 'alterada', { ...r.dados, pacote_id: destinoId }, { esperadoEventoId: r.meta.ultimo_evento_id, motivo })
    alterados += 1
      progresso?.(alterados)
  }
  const atual = base.cadastros[tipo]
  await base.salvarCadastro(tipo, atual.itens.filter((i) => i.id !== origemId), motivo, atual.versao)
  await base.salvarAliases([...base.aliases.filter((a) => !(a.cadastro === tipo && a.id_destino === origemId)), { cadastro: tipo, valor_original: origem.nome, id_destino: destinoId }])
  return alterados
}
