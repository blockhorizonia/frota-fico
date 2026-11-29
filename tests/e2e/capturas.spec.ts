import { test } from '@playwright/test'
import { abrirDemonstracao, ROTAS } from './apoio'

/** Capturas de todas as telas (desktop e celular, claro e escuro) para revisão visual. */
test('capturas de tela', async ({ page }, info) => {
  test.setTimeout(240_000)
  await abrirDemonstracao(page)
  for (const tamanho of [{ nome: 'desktop', w: 1440, h: 900 }, { nome: 'celular', w: 390, h: 844 }]) {
    await page.setViewportSize({ width: tamanho.w, height: tamanho.h })
    for (const tema of ['claro', 'escuro']) {
      await page.evaluate((t) => {
        localStorage.setItem('frota-fico:tema', t)
        document.documentElement.classList.toggle('dark', t === 'escuro')
      }, tema)
      for (const [nome, rota] of ROTAS) {
        await page.goto(`./${rota}`)
        await page.locator('main h1').waitFor()
        await page.waitForTimeout(500)
        await page.screenshot({ path: info.outputPath(`${tamanho.nome}-${tema}-${nome}.png`), fullPage: tamanho.nome === 'desktop' })
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./#/veiculos')
  await page.locator('tbody tr').first().click()
  await page.locator('main h1').waitFor()
  await page.screenshot({ path: info.outputPath('desktop-claro-ficha-veiculo.png'), fullPage: true })
  await page.getByRole('tab', { name: 'Histórico' }).click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: info.outputPath('desktop-claro-ficha-historico.png'), fullPage: true })
  await page.goto('./#/manutencoes')
  await page.locator('main a, main button').filter({ hasText: /^MAN-/ }).first().click().catch(() => undefined)
})
