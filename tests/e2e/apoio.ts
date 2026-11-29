import { expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

/** Erros do console durante o teste (devem ser zero). */
export function vigiarConsole(pagina: Page): string[] {
  const erros: string[] = []
  pagina.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') erros.push(`${m.type()}: ${m.text()}`)
  })
  pagina.on('pageerror', (e) => erros.push(`pageerror: ${e.message}`))
  return erros
}

export async function abrirDemonstracao(pagina: Page): Promise<void> {
  await pagina.goto('./')
  await pagina.getByRole('button', { name: /Modo demonstração/ }).click()
  await expect(pagina.getByRole('heading', { name: 'Painel executivo' })).toBeVisible({ timeout: 60_000 })
}

export async function semViolacoesAxe(pagina: Page, onde: string): Promise<void> {
  const r = await new AxeBuilder({ page: pagina }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const graves = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(
    graves.map((v) => `${onde}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([])
}

export const ROTAS = [
  ['painel', '#/'],
  ['veiculos', '#/veiculos'],
  ['manutencoes', '#/manutencoes'],
  ['manutencoes-tabela', '#/manutencoes?aba=tabela'],
  ['reservas', '#/reservas'],
  ['preventivas', '#/preventivas'],
  ['contratos', '#/contratos'],
  ['telemetria', '#/telemetria'],
  ['relatorios', '#/relatorios'],
  ['auditoria', '#/relatorios?aba=auditoria'],
  ['cadastros', '#/cadastros'],
  ['configuracoes', '#/configuracoes'],
  ['importacao', '#/importacao'],
  ['alertas', '#/alertas'],
] as const
