import type { Alias, ItemCadastro, TipoCadastro } from '../esquemas'
import { capitalizar, chaveTexto, levenshtein, slug } from '../regras/texto'

/**
 * Normalização assistida dos valores de texto livre da planilha.
 * Para cada cadastro: valores distintos → destino (item existente ou novo item).
 */

export interface ValorEncontrado {
  original: string
  quantidade: number
}

export type Destino = { tipo: 'existente'; id: string } | { tipo: 'novo'; nome: string } | { tipo: 'ignorar' }

export interface SugestaoValor {
  original: string
  quantidade: number
  destino: Destino
  motivo: string
  /** nomes parecidos que o usuário deve conferir (não agrupados automaticamente) */
  parecidos: string[]
}

export interface MapaNormalizacao {
  tipo: TipoCadastro
  valores: SugestaoValor[]
}

const CORRECOES: Record<string, string> = { hibrid: 'Híbrido', hibrido: 'Híbrido', 's-10': 'S10', crixas: 'Crixás', 'nova crixas': 'Nova Crixás' }

/** Nome "bonito" para um novo item a partir do valor da planilha. */
export function nomeCanonico(original: string): string {
  const limpo = original.replace(/\s+/g, ' ').trim()
  const corrigido = CORRECOES[chaveTexto(limpo)]
  if (corrigido) return corrigido
  const letras = limpo.replace(/[^A-Za-zÀ-ú]/g, '')
  if (letras.length > 4 && letras === letras.toUpperCase()) return capitalizar(limpo)
  return limpo
}

function semelhantes(a: string, b: string): boolean {
  const ka = chaveTexto(a).replace(/[^a-z0-9]/g, '')
  const kb = chaveTexto(b).replace(/[^a-z0-9]/g, '')
  if (ka === kb) return true
  if (Math.min(ka.length, kb.length) < 5) return false
  return levenshtein(ka, kb) <= 2
}

export function sugerirNormalizacao(
  tipo: TipoCadastro,
  encontrados: ValorEncontrado[],
  existentes: ItemCadastro[],
  aliases: Alias[],
): MapaNormalizacao {
  const ordenados = [...encontrados].sort((a, b) => b.quantidade - a.quantidade)
  const novos: { nome: string; chave: string }[] = []
  const valores: SugestaoValor[] = []

  for (const v of ordenados) {
    const alias = aliases.find((a) => a.cadastro === tipo && chaveTexto(a.valor_original) === chaveTexto(v.original))
    if (alias && existentes.some((e) => e.id === alias.id_destino)) {
      valores.push({ ...v, destino: { tipo: 'existente', id: alias.id_destino }, motivo: 'Mapeamento salvo anteriormente', parecidos: [] })
      continue
    }
    const exato = existentes.find((e) => chaveTexto(e.nome) === chaveTexto(v.original) || (e.codigo && chaveTexto(e.codigo) === chaveTexto(v.original)))
    if (exato) {
      valores.push({ ...v, destino: { tipo: 'existente', id: exato.id }, motivo: 'Igual a item cadastrado', parecidos: [] })
      continue
    }
    const corrigido = CORRECOES[chaveTexto(v.original)]
    const parecidoExistente = existentes.find((e) => semelhantes(e.nome, v.original) || (corrigido !== undefined && chaveTexto(e.nome) === chaveTexto(corrigido)))
    if (parecidoExistente) {
      valores.push({ ...v, destino: { tipo: 'existente', id: parecidoExistente.id }, motivo: `Parecido com "${parecidoExistente.nome}"`, parecidos: [] })
      continue
    }
    const grupo = novos.find((n) => n.chave === chaveTexto(nomeCanonico(v.original)) || semelhantes(n.nome, v.original))
    if (grupo) {
      valores.push({ ...v, destino: { tipo: 'novo', nome: grupo.nome }, motivo: `Agrupado com "${grupo.nome}"`, parecidos: [] })
      continue
    }
    const nome = nomeCanonico(v.original)
    novos.push({ nome, chave: chaveTexto(nome) })
    valores.push({ ...v, destino: { tipo: 'novo', nome }, motivo: 'Novo item', parecidos: [] })
  }

  // nomes que contêm outro (ex.: "Oficina Sol" e "Oficina Sol Norte") → só avisar
  const nomesDestino = [...new Set(valores.map((v) => (v.destino.tipo === 'novo' ? v.destino.nome : null)).filter((n): n is string => n !== null))]
  for (const v of valores) {
    if (v.destino.tipo !== 'novo') continue
    const meu = chaveTexto(v.destino.nome)
    v.parecidos = nomesDestino.filter((n) => {
      const outro = chaveTexto(n)
      return outro !== meu && outro.length >= 3 && (meu.includes(outro) || outro.includes(meu))
    })
  }
  return { tipo, valores }
}

/** Gera ids únicos para novos itens e devolve o resolvedor original → id. */
export function aplicarNormalizacao(
  mapa: MapaNormalizacao,
  existentes: ItemCadastro[],
  extras: (nome: string) => Partial<ItemCadastro> = () => ({}),
): { novosItens: ItemCadastro[]; resolver: Map<string, string | null>; aliases: Alias[] } {
  const usados = new Set(existentes.map((e) => e.id))
  const porNome = new Map<string, string>()
  const novosItens: ItemCadastro[] = []
  const resolver = new Map<string, string | null>()
  const aliases: Alias[] = []
  for (const v of mapa.valores) {
    let id: string | null = null
    if (v.destino.tipo === 'existente') id = v.destino.id
    else if (v.destino.tipo === 'novo') {
      const chave = chaveTexto(v.destino.nome)
      const ja = porNome.get(chave)
      if (ja) id = ja
      else {
        let candidato = slug(v.destino.nome)
        let n = 2
        while (usados.has(candidato)) candidato = `${slug(v.destino.nome).slice(0, 44)}-${n++}`
        usados.add(candidato)
        porNome.set(chave, candidato)
        novosItens.push({ id: candidato, nome: v.destino.nome, ativo: true, ...extras(v.destino.nome) })
        id = candidato
      }
    }
    resolver.set(chaveTexto(v.original), id)
    if (id && chaveTexto(v.original) !== chaveTexto(v.destino.tipo === 'novo' ? v.destino.nome : (existentes.find((e) => e.id === id)?.nome ?? ''))) {
      aliases.push({ cadastro: mapa.tipo, valor_original: v.original, id_destino: id })
    }
  }
  return { novosItens, resolver, aliases }
}
