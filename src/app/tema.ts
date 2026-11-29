import { useEffect, useState } from 'react'

type Tema = 'claro' | 'escuro'
const CHAVE = 'frota-fico:tema'

function temaInicial(): Tema {
  try {
    const salvo = localStorage.getItem(CHAVE)
    if (salvo === 'claro' || salvo === 'escuro') return salvo
  } catch {
    /* ignora */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'
}

export function aplicarTemaInicial(): void {
  document.documentElement.classList.toggle('dark', temaInicial() === 'escuro')
}

export function useTema() {
  const [tema, setTema] = useState<Tema>(temaInicial)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', tema === 'escuro')
  }, [tema])
  return {
    tema,
    alternar: () =>
      setTema((t) => {
        const novo = t === 'escuro' ? 'claro' : 'escuro'
        try {
          localStorage.setItem(CHAVE, novo)
        } catch {
          /* ignora */
        }
        return novo
      }),
  }
}
