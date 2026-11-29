import { chaveTexto } from './texto'

export interface ResultadoPacotes {
  codigos: string[]
  todos: boolean
}

/**
 * Converte o texto livre da planilha em códigos de pacote.
 * "1, 2 3 e super" → ["1","2","3","super"]; "Todos os pacotes" → todos.
 */
export function interpretarPacotes(valor: unknown): ResultadoPacotes {
  if (valor === null || valor === undefined) return { codigos: [], todos: false }
  const texto = chaveTexto(String(valor))
  if (!texto) return { codigos: [], todos: false }
  if (texto.includes('todos')) return { codigos: [], todos: true }
  const codigos: string[] = []
  for (const parte of texto.split(/,|\s+e\s+|\s+|;|\//)) {
    const p = parte.trim()
    if (!p) continue
    if (p.startsWith('super')) codigos.push('super')
    else if (/^\d+$/.test(p)) codigos.push(String(Number(p)))
  }
  return { codigos: [...new Set(codigos)], todos: false }
}
