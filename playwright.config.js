import { defineConfig } from '@playwright/test'

// Tests end-to-end (npm run test:e2e). Compilan la app y la sirven con
// `vite preview` en otro puerto (mismo build que va a producción, sin la
// compilación bajo demanda del dev server, que hacía los tests lentos y
// erráticos). Usan datos de prueba (tests/e2e/fixtures), no los reales.
// Local: usa Microsoft Edge instalado (sin descargar nada). En CI, Chromium.
const PUERTO = 5190
const BASE = `http://localhost:${PUERTO}/stock-lens/`

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.js',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    // Con baseURL terminada en "/" los goto('#/ruta') quedan bajo /stock-lens/.
    baseURL: BASE,
    channel: process.env.CI ? undefined : 'msedge',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PUERTO} --strictPort`,
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
