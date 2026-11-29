import type { ItemCadastro, TipoCadastro } from '../esquemas'

/** Valores genéricos que toda base nova já recebe (nenhum dado pessoal). */
export const CADASTROS_INICIAIS: Partial<Record<TipoCadastro, ItemCadastro[]>> = {
  pacotes: [
    ...['1', '2', '3', '4', '5', '6', '7', '8'].map((c) => ({ id: `pacote-${c}`, nome: `Pacote ${c}`, codigo: c, ativo: true })),
    { id: 'pacote-super', nome: 'Superestrutura', codigo: 'super', ativo: true },
  ],
  combustiveis: [
    { id: 'flex', nome: 'Flex', ativo: true },
    { id: 'diesel', nome: 'Diesel', ativo: true },
    { id: 'hibrido', nome: 'Híbrido', ativo: true },
  ],
  regionais: [
    { id: 'reg-01', nome: 'Reg 01', ativo: true },
    { id: 'reg-02', nome: 'Reg 02', ativo: true },
  ],
  projetos: [{ id: 'fico', nome: 'FICO', ativo: true }],
  'tipos-cartao': [
    { id: 'amarelo', nome: 'Amarelo', cor_hex: '#EAB308', ativo: true },
    { id: 'azul', nome: 'Azul', cor_hex: '#2563EB', ativo: true },
    { id: 'verde', nome: 'Verde', cor_hex: '#16A34A', ativo: true },
    { id: 'vermelho', nome: 'Vermelho', cor_hex: '#DC2626', ativo: true },
    { id: 'coletivo', nome: 'Coletivo', cor_hex: '#7C3AED', ativo: true },
    { id: 'reserva', nome: 'Reserva', cor_hex: '#64748B', ativo: true },
  ],
}
