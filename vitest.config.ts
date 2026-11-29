import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/lib/regras/**', 'src/lib/dados/**', 'src/lib/importacao/**', 'src/lib/calculos/**', 'src/lib/servicos/**'],
      thresholds: { 'src/lib/regras/**': { lines: 90 }, 'src/lib/dados/**': { lines: 80 } },
    },
  },
})
