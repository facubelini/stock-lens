import { test, expect, fixture } from './helpers.js'

test.describe('Listado (home)', () => {
  test('carga la lista con los tickers de prueba y los KPIs', async ({ page }) => {
    await page.goto('#/')
    await expect(page.getByRole('heading', { name: 'Listado' })).toBeVisible()
    const n = fixture('listado.json').acciones.length
    await expect(page.getByRole('button', { name: /Tickers activos/ })).toContainText(String(n))
  })

  test('las explicaciones de KPIs y Score son botones ⓘ que abren un panel', async ({ page }) => {
    await page.goto('#/')
    const kpis = page.getByText('Cómo se calculan los KPIs')
    await expect(kpis).toBeVisible()
    await expect(page.getByText('Solo cuentan los tickers con Warren Score')).toBeHidden()
    await kpis.click()
    await expect(page.getByText('Solo cuentan los tickers con Warren Score')).toBeVisible()
    await page.getByText('Cómo se calcula el Score').click()
    await expect(page.getByText('Promedio ponderado de 3 partes')).toBeVisible()
  })

  test('el menú "Mi lista y respaldo" agrupa las acciones secundarias', async ({ page }) => {
    await page.goto('#/')
    await expect(page.getByRole('button', { name: /Backup config/ })).toBeHidden()
    await page.getByRole('button', { name: /Mi lista y respaldo/ }).click()
    for (const t of [/Cargar Excel/, /Backup config/, /Restaurar config/, /alta automática/]) {
      await expect(page.getByRole('button', { name: t })).toBeVisible()
    }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: /Backup config/ })).toBeHidden()
  })

  test('el header muestra la frescura de los datos', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 })
    await page.goto('#/')
    await expect(page.locator('header').getByText(/hace \d+ h|recién/)).toBeVisible()
  })

  test('las rutas cripto-v2 y cripto-v3 ya no existen', async ({ page }) => {
    for (const ruta of ['cripto-v2', 'cripto-v3']) {
      await page.goto(`#/${ruta}`)
      await expect(page.getByText('Página no encontrada')).toBeVisible()
    }
  })
})
