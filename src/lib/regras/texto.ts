/** Chave de comparação: minúsculas, sem acento, sem espaços extras. */
export function chaveTexto(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Distância de Levenshtein (para sugerir agrupamento de nomes parecidos). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const atual = [i]
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1
      atual[j] = Math.min((atual[j - 1] ?? 0) + 1, (anterior[j] ?? 0) + 1, (anterior[j - 1] ?? 0) + custo)
    }
    anterior = atual
  }
  return anterior[b.length] ?? 0
}

/** Gera um id estável e seguro para caminhos a partir de um nome. */
export function slug(valor: string): string {
  const base = chaveTexto(valor)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return base.length >= 3 ? base : `${base || 'item'}-x`
}

/** Primeira letra maiúscula em cada palavra (para nomes vindos todos em maiúsculas/minúsculas). */
export function capitalizar(valor: string): string {
  return valor
    .trim()
    .toLowerCase()
    .replace(/(^|\s|-)(\p{L})/gu, (_, sep: string, letra: string) => sep + letra.toUpperCase())
}
