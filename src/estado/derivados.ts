import { useEffect, useMemo, useState } from 'react'
import { useSessao } from './sessao'
import { calcularAlertas, criarContexto, derivarVeiculos, type Contexto, type VeiculoDerivado } from '../lib/calculos'
import type { Perfil } from '../lib/esquemas'

/** Atualiza "agora" a cada minuto para os contadores de SLA andarem sozinhos. */
export function useAgora(intervaloMs = 60_000): Date {
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), intervaloMs)
    return () => clearInterval(t)
  }, [intervaloMs])
  return agora
}

export interface Derivados {
  ctx: Contexto
  veiculos: VeiculoDerivado[]
  porPlaca: Map<string, VeiculoDerivado>
}

export function useDerivados(): Derivados {
  const base = useSessao((s) => s.base)
  const versao = useSessao((s) => s.versao)
  const agora = useAgora()
  return useMemo(() => {
    if (!base) throw new Error('Base não conectada')
    const ctx = criarContexto(base, agora)
    const veiculos = derivarVeiculos(ctx)
    return { ctx, veiculos, porPlaca: new Map(veiculos.map((v) => [v.registro.dados.placa, v])) }
    // versao muda a cada gravação/recarga (a base é mutável)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, versao, agora])
}

export function useAlertas() {
  const { ctx, veiculos } = useDerivados()
  const base = useSessao((s) => s.base)
  const usuario = useSessao((s) => s.usuario)
  return useMemo(() => {
    const todos = calcularAlertas(ctx, veiculos, base?.problemas.length ?? 0)
    if (!usuario) return todos
    // fiscal vê primeiro a própria carteira; gerente, a própria gerência
    const meus = (a: (typeof todos)[number]) =>
      (usuario.perfil === 'fiscal' && a.fiscal === usuario.id) || (usuario.perfil === 'gerente' && !!a.gerencia && usuario.gerencia_ids.includes(a.gerencia))
    return [...todos.filter(meus), ...todos.filter((a) => !meus(a))]
  }, [ctx, veiculos, base, usuario])
}

/** Permissões da interface (a segurança real é a permissão da pasta). */
export function usePermissoes() {
  const usuario = useSessao((s) => s.usuario)
  const somenteLeitura = useSessao((s) => s.base?.somenteLeitura ?? true)
  const perfil: Perfil = usuario?.perfil ?? 'leitura'
  const edita = !somenteLeitura && (perfil === 'admin' || perfil === 'gestor_frota')
  return {
    perfil,
    somenteLeitura,
    editarVeiculos: edita,
    editarCadastros: edita,
    configuracoes: !somenteLeitura && perfil === 'admin',
    /** fiscal pode criar/editar OS e reservas dos veículos em que é fiscal */
    editarOS: (fiscalDoVeiculo: string | null) => !somenteLeitura && (edita || (perfil === 'fiscal' && fiscalDoVeiculo === usuario?.id)),
    observacoesVeiculo: (fiscalDoVeiculo: string | null) => !somenteLeitura && (edita || (perfil === 'fiscal' && fiscalDoVeiculo === usuario?.id)),
    /** gerente só vê a própria gerência */
    filtraGerencia: perfil === 'gerente' ? (usuario?.gerencia_ids ?? []) : null,
  }
}
