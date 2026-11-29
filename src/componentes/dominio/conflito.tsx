import { useState } from 'react'
import { Botao, Modal } from '../ui'
import { ErroConflito } from '../../lib/dados/base'
import { formatarDataHora } from '../../lib/regras/formatos'

/**
 * Hook para tratar conflito de edição simultânea:
 * mostra as diferenças e deixa o usuário escolher manter o seu ou o do outro.
 */
export function useConflito() {
  const [conflito, setConflito] = useState<{ erro: ErroConflito; meus: Record<string, unknown>; aoManterMeu: () => Promise<void>; aoManterOutro: () => void } | null>(null)

  const modal = conflito ? (
    <Modal
      aberto
      titulo="Outra pessoa alterou este item"
      aoFechar={() => setConflito(null)}
      largura="lg"
      rodape={
        <>
          <Botao
            onClick={() => {
              conflito.aoManterOutro()
              setConflito(null)
            }}
          >
            Manter a versão de {conflito.erro.autorNoDisco.nome}
          </Botao>
          <Botao
            variante="primario"
            onClick={async () => {
              await conflito.aoManterMeu()
              setConflito(null)
            }}
          >
            Manter a minha versão
          </Botao>
        </>
      }
    >
      <p className="mb-3 text-sm">
        <strong>{conflito.erro.autorNoDisco.nome}</strong> salvou este item em {formatarDataHora(conflito.erro.emNoDisco)}, enquanto você editava. Compare os campos que diferem:
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-borda text-left text-xs uppercase text-texto-2">
            <th scope="col" className="py-2">
              Campo
            </th>
            <th scope="col">Versão de {conflito.erro.autorNoDisco.nome}</th>
            <th scope="col">Sua versão</th>
          </tr>
        </thead>
        <tbody>
          {Object.keys({ ...conflito.erro.dadosNoDisco, ...conflito.meus })
            .filter((c) => JSON.stringify(conflito.erro.dadosNoDisco[c] ?? null) !== JSON.stringify(conflito.meus[c] ?? null))
            .map((c) => (
              <tr key={c} className="border-b border-borda align-top">
                <td className="py-2 pr-2 font-medium">{c}</td>
                <td className="py-2 pr-2 break-all">{String(JSON.stringify(conflito.erro.dadosNoDisco[c] ?? null))}</td>
                <td className="py-2 break-all">{String(JSON.stringify(conflito.meus[c] ?? null))}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-texto-2">Qualquer escolha fica registrada no histórico como “resolução de conflito”.</p>
    </Modal>
  ) : null

  return {
    modal,
    tratar: (erro: unknown, meus: Record<string, unknown>, aoManterMeu: () => Promise<void>, aoManterOutro: () => void): boolean => {
      if (erro instanceof ErroConflito) {
        setConflito({ erro, meus, aoManterMeu, aoManterOutro })
        return true
      }
      return false
    },
  }
}
