import { create } from 'zustand'

export interface Aviso {
  id: number
  tipo: 'sucesso' | 'erro' | 'info'
  texto: string
}

interface EstadoAvisos {
  avisos: Aviso[]
  mostrar: (tipo: Aviso['tipo'], texto: string) => void
  fechar: (id: number) => void
}

let proximo = 1

export const useAvisos = create<EstadoAvisos>((set) => ({
  avisos: [],
  mostrar(tipo, texto) {
    const id = proximo++
    set((s) => ({ avisos: [...s.avisos.slice(-3), { id, tipo, texto }] }))
    setTimeout(() => set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) })), tipo === 'erro' ? 8000 : 4000)
  },
  fechar(id) {
    set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) }))
  },
}))

export const avisar = {
  sucesso: (t: string) => useAvisos.getState().mostrar('sucesso', t),
  erro: (t: string) => useAvisos.getState().mostrar('erro', t),
  info: (t: string) => useAvisos.getState().mostrar('info', t),
}
