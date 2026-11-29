import { ErroArmazenamento, partesDoCaminho, type EntradaPasta, type StorageAdapter } from './adapter'

/**
 * Adapter baseado em FileSystemDirectoryHandle.
 * Serve tanto para a pasta escolhida pelo usuário (File System Access API)
 * quanto para o Origin Private File System (modo demonstração e testes E2E),
 * porque as duas APIs usam o mesmo tipo de handle.
 */
export class HandleAdapter implements StorageAdapter {
  constructor(
    private readonly raiz: FileSystemDirectoryHandle,
    public readonly descricao: string,
  ) {}

  private async pasta(partes: string[], criar: boolean): Promise<FileSystemDirectoryHandle | null> {
    let atual = this.raiz
    for (const parte of partes) {
      try {
        atual = await atual.getDirectoryHandle(parte, { create: criar })
      } catch (erro) {
        if (!criar && isNaoEncontrado(erro)) return null
        throw new ErroArmazenamento(`Não foi possível acessar a pasta "${partes.join('/')}"`, partes.join('/'), erro)
      }
    }
    return atual
  }

  private async arquivo(caminho: string, criar: boolean): Promise<FileSystemFileHandle | null> {
    const partes = partesDoCaminho(caminho)
    const nome = partes.pop()
    if (!nome) throw new ErroArmazenamento('Caminho de arquivo vazio', caminho)
    const pasta = await this.pasta(partes, criar)
    if (!pasta) return null
    try {
      return await pasta.getFileHandle(nome, { create: criar })
    } catch (erro) {
      if (!criar && (isNaoEncontrado(erro) || isTipoErrado(erro))) return null
      throw new ErroArmazenamento(`Não foi possível acessar o arquivo "${caminho}"`, caminho, erro)
    }
  }

  async lerTexto(caminho: string): Promise<string | null> {
    const handle = await this.arquivo(caminho, false)
    if (!handle) return null
    const arquivo = await handle.getFile()
    return arquivo.text()
  }

  async lerBytes(caminho: string): Promise<Uint8Array | null> {
    const handle = await this.arquivo(caminho, false)
    if (!handle) return null
    const arquivo = await handle.getFile()
    return new Uint8Array(await arquivo.arrayBuffer())
  }

  async gravarTexto(caminho: string, conteudo: string): Promise<void> {
    await this.gravarBytes(caminho, new TextEncoder().encode(conteudo))
  }

  async gravarBytes(caminho: string, conteudo: Uint8Array): Promise<void> {
    const handle = await this.arquivo(caminho, true)
    if (!handle) throw new ErroArmazenamento('Arquivo não criado', caminho)
    try {
      // createWritable grava num arquivo temporário e só troca no close():
      // nunca fica um arquivo pela metade.
      const escrita = await handle.createWritable()
      await escrita.write(conteudo as Uint8Array<ArrayBuffer>)
      await escrita.close()
    } catch (erro) {
      throw new ErroArmazenamento(`Falha ao gravar "${caminho}"`, caminho, erro)
    }
  }

  async existe(caminho: string): Promise<boolean> {
    const partes = partesDoCaminho(caminho)
    const nome = partes.pop()
    if (!nome) return true
    const pasta = await this.pasta(partes, false)
    if (!pasta) return false
    for await (const [chave] of pasta.entries()) {
      if (chave === nome) return true
    }
    return false
  }

  async listar(caminhoPasta: string): Promise<EntradaPasta[]> {
    const pasta = await this.pasta(partesDoCaminho(caminhoPasta), false)
    if (!pasta) return []
    const entradas: EntradaPasta[] = []
    for await (const [nome, handle] of pasta.entries()) {
      entradas.push({ nome, tipo: handle.kind === 'directory' ? 'pasta' : 'arquivo' })
    }
    return entradas.sort((a, b) => a.nome.localeCompare(b.nome))
  }

  async remover(caminho: string): Promise<void> {
    const partes = partesDoCaminho(caminho)
    const nome = partes.pop()
    if (!nome) return
    const pasta = await this.pasta(partes, false)
    if (!pasta) return
    try {
      await pasta.removeEntry(nome, { recursive: true })
    } catch (erro) {
      if (!isNaoEncontrado(erro)) throw new ErroArmazenamento(`Falha ao remover "${caminho}"`, caminho, erro)
    }
  }

  async podeGravar(): Promise<boolean> {
    const caminho = '_sistema/.teste-gravacao'
    try {
      await this.gravarTexto(caminho, String(Date.now()))
      await this.remover(caminho)
      return true
    } catch {
      return false
    }
  }
}

function isNaoEncontrado(erro: unknown): boolean {
  return erro instanceof DOMException && erro.name === 'NotFoundError'
}

function isTipoErrado(erro: unknown): boolean {
  return erro instanceof DOMException && erro.name === 'TypeMismatchError'
}
