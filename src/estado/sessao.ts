import { create } from 'zustand'
import { del, get, set } from 'idb-keyval'
import { HandleAdapter } from '../lib/armazenamento/handle-adapter'
import type { StorageAdapter } from '../lib/armazenamento/adapter'
import { BaseDados, mensagemDeErro } from '../lib/dados/base'
import { adapterDeBackup, backupDiario } from '../lib/dados/backup'
import type { Usuario } from '../lib/esquemas'

export type ModoBase = 'pasta' | 'demonstracao' | 'consulta'

interface EstadoSessao {
  base: BaseDados | null
  modo: ModoBase | null
  nomePasta: string
  usuario: Usuario | null
  carregando: boolean
  progresso: string
  erro: string | null
  versao: number
  conectarPasta: (criarNova: boolean) => Promise<void>
  /** Ao abrir/recarregar a página: reabre a última pasta (se a permissão continua dada) ou a demonstração. */
  retomarSessao: () => Promise<void>
  reconectarPastaSalva: () => Promise<boolean>
  abrirDemonstracao: () => Promise<void>
  abrirBackupConsulta: (arquivo: File) => Promise<void>
  escolherUsuario: (usuario: Usuario) => void
  sairDaPasta: () => Promise<void>
  trocarUsuario: () => void
}

const CHAVE_HANDLE = 'frota-fico:pasta'
const CHAVE_USUARIO = 'frota-fico:usuario'
const CHAVE_DEMO = 'frota-fico-demonstracao'
const CHAVE_MODO = 'frota-fico:ultimo-modo'

function lembrarModo(modo: ModoBase | null): void {
  try {
    if (modo && modo !== 'consulta') localStorage.setItem(CHAVE_MODO, modo)
    else localStorage.removeItem(CHAVE_MODO)
  } catch {
    /* sem armazenamento: não reabre sozinho */
  }
}

export const suportaPasta = (): boolean => typeof window !== 'undefined' && 'showDirectoryPicker' in window

function lerUsuarioSalvo(base: BaseDados): Usuario | null {
  try {
    const salvo = localStorage.getItem(`${CHAVE_USUARIO}:${base.manifesto?.id_base ?? ''}`)
    if (!salvo) return null
    return base.usuarios.find((u) => u.id === salvo && u.ativo) ?? null
  } catch {
    return null
  }
}

let cancelarAssinatura: (() => void) | null = null

export const useSessao = create<EstadoSessao>((setState, getState) => {
  async function abrir(adapter: StorageAdapter, modo: ModoBase, nome: string, criarNova: boolean): Promise<void> {
    setState({ carregando: true, erro: null, progresso: 'Abrindo a pasta…' })
    try {
      let base: BaseDados
      if (criarNova) {
        if (await BaseDados.eBaseValida(adapter)) throw new Error('Esta pasta já contém uma base. Use "Conectar pasta existente".')
        const conteudo = await adapter.listar('')
        if (conteudo.some((e) => !e.nome.startsWith('.'))) throw new Error('Escolha uma pasta vazia para criar uma base nova.')
        base = await BaseDados.criarNova(adapter, nome)
      } else {
        if (!(await BaseDados.eBaseValida(adapter))) {
          throw new Error('Esta pasta não é uma base do sistema. Escolha a pasta FROTA-FICO-DADOS ou crie uma base nova.')
        }
        base = new BaseDados(adapter)
        await base.carregar((feito, total, etapa) => setState({ progresso: `${etapa} (${feito}/${total})` }))
      }
      if (modo === 'consulta') base.somenteLeitura = true
      cancelarAssinatura?.()
      cancelarAssinatura = base.aoMudar(() => {
        const atual = getState().usuario
        const atualizado = atual ? (base.usuarios.find((u) => u.id === atual.id) ?? atual) : null
        setState((s) => ({ versao: s.versao + 1, usuario: atualizado }))
      })
      const usuario = lerUsuarioSalvo(base)
      if (usuario) base.definirAutor({ id: usuario.id, nome: usuario.nome })
      setState({ base, modo, nomePasta: nome, usuario, carregando: false, progresso: '', versao: getState().versao + 1 })
      lembrarModo(modo)
      if (modo === 'pasta' && !base.somenteLeitura) backupDiario(adapter).catch((e) => console.error('Backup diário falhou', e))
    } catch (erro) {
      setState({ carregando: false, progresso: '', erro: mensagemDeErro(erro) })
    }
  }

  return {
    base: null,
    modo: null,
    nomePasta: '',
    usuario: null,
    carregando: false,
    progresso: '',
    erro: null,
    versao: 0,

    async conectarPasta(criarNova) {
      if (!suportaPasta()) {
        setState({ erro: 'Este navegador não permite editar pastas. Use Chrome ou Edge no computador.' })
        return
      }
      try {
        const handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'frota-fico' })
        await set(CHAVE_HANDLE, handle)
        await abrir(new HandleAdapter(handle, handle.name), 'pasta', handle.name, criarNova)
      } catch (erro) {
        if (erro instanceof DOMException && erro.name === 'AbortError') return
        setState({ erro: mensagemDeErro(erro) })
      }
    },

    async retomarSessao() {
      let modo: string | null
      try {
        modo = localStorage.getItem(CHAVE_MODO)
      } catch {
        return
      }
      if (modo === 'demonstracao' && 'storage' in navigator) {
        await getState().abrirDemonstracao()
        return
      }
      if (modo === 'pasta' && suportaPasta()) {
        try {
          const handle = await get<FileSystemDirectoryHandle>(CHAVE_HANDLE)
          // sem gesto do usuário só dá para reabrir se o navegador manteve a permissão
          if (handle && (await handle.queryPermission({ mode: 'readwrite' })) === 'granted') {
            await abrir(new HandleAdapter(handle, handle.name), 'pasta', handle.name, false)
          }
        } catch {
          /* segue para a tela de conexão */
        }
      }
    },

    async reconectarPastaSalva() {
      if (!suportaPasta()) return false
      try {
        const handle = await get<FileSystemDirectoryHandle>(CHAVE_HANDLE)
        if (!handle) return false
        let permissao = await handle.queryPermission({ mode: 'readwrite' })
        if (permissao !== 'granted') permissao = await handle.requestPermission({ mode: 'readwrite' })
        if (permissao !== 'granted') return false
        await abrir(new HandleAdapter(handle, handle.name), 'pasta', handle.name, false)
        return getState().base !== null
      } catch (erro) {
        setState({ erro: mensagemDeErro(erro) })
        return false
      }
    },

    async abrirDemonstracao() {
      try {
        const raiz = await navigator.storage.getDirectory()
        const pasta = await raiz.getDirectoryHandle(CHAVE_DEMO, { create: true })
        const adapter = new HandleAdapter(pasta, 'Demonstração')
        if (!(await BaseDados.eBaseValida(adapter))) {
          // cria e preenche ANTES de mostrar a base, para não aparecer a tela "Quem é você?" no meio
          setState({ carregando: true, erro: null, progresso: 'Criando dados de exemplo…' })
          const { popularDemonstracao } = await import('../lib/dados/demonstracao')
          const nova = await BaseDados.criarNova(adapter, 'Demonstração')
          await popularDemonstracao(nova)
          try {
            localStorage.setItem(`${CHAVE_USUARIO}:${nova.manifesto?.id_base ?? ''}`, 'u-admin-demo')
          } catch {
            /* ignora */
          }
        }
        await abrir(adapter, 'demonstracao', 'Demonstração', false)
      } catch (erro) {
        setState({ carregando: false, erro: mensagemDeErro(erro) })
      }
    },

    async abrirBackupConsulta(arquivo) {
      try {
        const bytes = new Uint8Array(await arquivo.arrayBuffer())
        await abrir(adapterDeBackup(bytes, arquivo.name), 'consulta', arquivo.name, false)
      } catch (erro) {
        setState({ erro: mensagemDeErro(erro) })
      }
    },

    escolherUsuario(usuario) {
      const base = getState().base
      if (!base) return
      base.definirAutor({ id: usuario.id, nome: usuario.nome })
      try {
        localStorage.setItem(`${CHAVE_USUARIO}:${base.manifesto?.id_base ?? ''}`, usuario.id)
      } catch {
        /* armazenamento do navegador indisponível: segue sem lembrar */
      }
      setState({ usuario })
    },

    trocarUsuario() {
      const base = getState().base
      if (base) {
        try {
          localStorage.removeItem(`${CHAVE_USUARIO}:${base.manifesto?.id_base ?? ''}`)
        } catch {
          /* ignora */
        }
      }
      setState({ usuario: null })
    },

    async sairDaPasta() {
      const base = getState().base
      await base?.finalizarPendentes().catch(() => undefined)
      cancelarAssinatura?.()
      cancelarAssinatura = null
      if (getState().modo === 'pasta') await del(CHAVE_HANDLE)
      lembrarModo(null)
      setState({ base: null, modo: null, usuario: null, nomePasta: '', erro: null })
    },
  }
})

/** Base garantida (use dentro do layout autenticado). */
export function useBase(): BaseDados {
  const base = useSessao((s) => s.base)
  if (!base) throw new Error('Base não conectada')
  return base
}
