import { defineConfig, devices } from '@playwright/test'

const PORTA = 4173
const BASE = process.env.BASE_PATH ?? '/frota-fico/'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORTA}${BASE}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Chrome do sistema quando existir (CI usa o Chromium do Playwright)
    ...(process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {}),
  },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `BASE_PATH=${BASE} npx vite preview --port ${PORTA} --strictPort`,
    url: `http://localhost:${PORTA}${BASE}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
