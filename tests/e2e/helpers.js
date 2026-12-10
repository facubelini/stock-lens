import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as base, expect } from '@playwright/test'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
export const fixture = (nombre) => JSON.parse(readFileSync(join(FIXTURES, nombre), 'utf8'))
const DISPONIBLES = new Set(readdirSync(FIXTURES))

// Todos los tests: datos de prueba en lugar de los publicados, internet
// bloqueado (logos, noticias) y falla si la página tira un error de JS.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errores = []
    page.on('pageerror', (e) => errores.push(e.message))

    await page.route('**/data/**', (route) => {
      const url = new URL(route.request().url())
      const nombre = url.pathname.split('/data/')[1]
      if (DISPONIBLES.has(nombre)) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: readFileSync(join(FIXTURES, nombre)) })
      }
      return route.fulfill({ status: 404, body: 'not found' })
    })
    // Nada sale a internet.
    await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort())

    await use(page)
    expect(errores, 'errores de JavaScript en la página').toEqual([])
  },
})

export { expect }
