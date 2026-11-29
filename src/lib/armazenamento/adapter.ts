/**
 * Interface única de acesso à pasta de dados.
 * As telas e os repositórios nunca falam com a API de arquivos diretamente.
 * Caminhos são sempre relativos à raiz da pasta, separados por "/".
 */
export interface EntradaPasta {
  nome: string
  tipo: 'arquivo' | 'pasta'
}

export interface StorageAdapter {
  readonly descricao: string
  lerTexto(caminho: string): Promise<string | null>
  gravarTexto(caminho: string, conteudo: string): Promise<void>
  lerBytes(caminho: string): Promise<Uint8Array | null>
  gravarBytes(caminho: string, conteudo: Uint8Array): Promise<void>
  existe(caminho: string): Promise<boolean>
  listar(caminhoPasta: string): Promise<EntradaPasta[]>
  remover(caminho: string): Promise<void>
  podeGravar(): Promise<boolean>
}

export class ErroArmazenamento extends Error {
  constructor(
    mensagem: string,
    public readonly caminho: string,
    public readonly causa?: unknown,
  ) {
    super(mensagem)
    this.name = 'ErroArmazenamento'
  }
}

const SEGMENTO_VALIDO = /^[A-Za-z0-9_.@-]+$/

/** Valida um caminho: impede "..", barras duplas e caracteres fora do padrão. */
export function partesDoCaminho(caminho: string): string[] {
  const partes = caminho.split('/').filter((p) => p.length > 0)
  for (const parte of partes) {
    if (parte === '.' || parte === '..' || !SEGMENTO_VALIDO.test(parte)) {
      throw new ErroArmazenamento(`Caminho inválido: "${caminho}"`, caminho)
    }
  }
  return partes
}

export async function lerJson<T>(adapter: StorageAdapter, caminho: string): Promise<T | null> {
  const texto = await adapter.lerTexto(caminho)
  if (texto === null) return null
  return JSON.parse(texto) as T
}

export async function gravarJson(adapter: StorageAdapter, caminho: string, dado: unknown): Promise<void> {
  await adapter.gravarTexto(caminho, JSON.stringify(dado, null, 2) + '\n')
}
