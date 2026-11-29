import { partesDoCaminho, type EntradaPasta, type StorageAdapter } from './adapter'

/** Adapter em memória: usado nos testes unitários e no modo consulta de backup. */
export class MemoriaAdapter implements StorageAdapter {
  readonly descricao: string
  private readonly arquivos = new Map<string, Uint8Array>()

  constructor(descricao = 'Memória', private readonly somenteLeitura = false) {
    this.descricao = descricao
  }

  private chave(caminho: string): string {
    return partesDoCaminho(caminho).join('/')
  }

  async lerTexto(caminho: string): Promise<string | null> {
    const bytes = this.arquivos.get(this.chave(caminho))
    return bytes ? new TextDecoder().decode(bytes) : null
  }

  async lerBytes(caminho: string): Promise<Uint8Array | null> {
    return this.arquivos.get(this.chave(caminho)) ?? null
  }

  async gravarTexto(caminho: string, conteudo: string): Promise<void> {
    await this.gravarBytes(caminho, new TextEncoder().encode(conteudo))
  }

  async gravarBytes(caminho: string, conteudo: Uint8Array): Promise<void> {
    if (this.somenteLeitura) throw new Error('Pasta em modo somente leitura')
    this.arquivos.set(this.chave(caminho), conteudo)
  }

  async existe(caminho: string): Promise<boolean> {
    const chave = this.chave(caminho)
    if (this.arquivos.has(chave)) return true
    const prefixo = chave + '/'
    for (const k of this.arquivos.keys()) if (k.startsWith(prefixo)) return true
    return false
  }

  async listar(caminhoPasta: string): Promise<EntradaPasta[]> {
    const base = partesDoCaminho(caminhoPasta).join('/')
    const prefixo = base ? base + '/' : ''
    const vistos = new Map<string, EntradaPasta>()
    for (const k of this.arquivos.keys()) {
      if (!k.startsWith(prefixo)) continue
      const resto = k.slice(prefixo.length)
      const [primeiro, ...depois] = resto.split('/')
      if (!primeiro) continue
      vistos.set(primeiro, { nome: primeiro, tipo: depois.length > 0 ? 'pasta' : 'arquivo' })
    }
    return [...vistos.values()].sort((a, b) => a.nome.localeCompare(b.nome))
  }

  async remover(caminho: string): Promise<void> {
    if (this.somenteLeitura) throw new Error('Pasta em modo somente leitura')
    const chave = this.chave(caminho)
    this.arquivos.delete(chave)
    for (const k of [...this.arquivos.keys()]) if (k.startsWith(chave + '/')) this.arquivos.delete(k)
  }

  async podeGravar(): Promise<boolean> {
    return !this.somenteLeitura
  }

  /** Lista todos os caminhos (uso em backup e testes). */
  todosOsCaminhos(): string[] {
    return [...this.arquivos.keys()].sort()
  }

  carregarArquivos(arquivos: Record<string, Uint8Array>): void {
    for (const [caminho, bytes] of Object.entries(arquivos)) this.arquivos.set(this.chave(caminho), bytes)
  }
}
