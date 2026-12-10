import { test, expect } from './helpers.js'

test.describe('Super Screener Consolidado', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('#/super-screener')
    await expect(page.getByRole('heading', { name: /Super Screener Consolidado/ })).toBeVisible()
    await expect(page.locator('tbody tr').first()).toBeVisible()
  })

  test('muestra puntaje, veredicto y el voto de cada fuente por ticker', async ({ page }) => {
    const fila = page.locator('tbody tr', { hasText: 'NVDA' })
    await expect(fila).toBeVisible()
    await expect(fila).toContainText(/Compra|Neutral|Evitar/)
    await expect(fila).toContainText(/\d+\/\d+/) // fuentes a favor
    await expect(page.getByText(/Régimen de mercado/)).toBeVisible()
  })

  test('la columna "5 ruedas" sale del historial', async ({ page }) => {
    await expect(page.getByRole('columnheader', { name: '5 ruedas', exact: true })).toBeVisible()
    await expect(page.locator('tbody tr', { hasText: 'NVDA' })).toContainText('▲')
  })

  test('filtrar por veredicto con las tarjetas', async ({ page }) => {
    const total = await page.locator('tbody tr').count()
    await page.getByRole('button', { name: /^Evitar/ }).click()
    await expect(page.getByRole('button', { name: /^Evitar/ })).toHaveAttribute('aria-pressed', 'true')
    expect(await page.locator('tbody tr').count()).toBeLessThanOrEqual(total)
  })

  test('los pesos son ajustables, se marcan como personalizados y se guardan', async ({ page }) => {
    await page.getByText('Ajustar pesos de cada screener').click()
    await page.getByLabel('Peso de Warren Score').fill('0')
    await expect(page.getByText('personalizado')).toBeVisible()
    await page.reload()
    await expect(page.getByText('personalizado')).toBeVisible()
    await page.getByText('Ajustar pesos de cada screener').click()
    await page.getByRole('button', { name: /Volver a los pesos de fábrica/ }).click()
    await expect(page.getByText('personalizado')).toBeHidden()
  })

  test('el contexto de mercado se puede desactivar', async ({ page }) => {
    // El fixture trae un régimen "mixto" (52,6/100), que endurece los cortes.
    const check = page.getByLabel('Aplicar contexto de mercado')
    await expect(check).toBeChecked()
    await expect(page.getByText(/endurecidos \+4 puntos/)).toBeVisible()
    await check.uncheck()
    await expect(page.getByText('Ajuste de mercado desactivado')).toBeVisible()
  })

  test('guarda una vista de filtros y la recuerda al recargar', async ({ page }) => {
    await page.getByRole('button', { name: /^Neutral/ }).click()
    await page.getByLabel('Nombre de la vista').fill('Solo neutrales')
    await page.getByRole('button', { name: /Guardar vista/ }).click()
    await page.reload()
    await expect(page.getByLabel('Vistas guardadas').locator('option', { hasText: 'Solo neutrales' })).toHaveCount(1)
    await page.getByLabel('Vistas guardadas').selectOption('Solo neutrales')
    await expect(page.getByRole('button', { name: /^Neutral/ })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: /Borrar/ }).click()
    await expect(page.getByLabel('Vistas guardadas').locator('option', { hasText: 'Solo neutrales' })).toHaveCount(0)
  })

  test('elegir dos tickers lleva al comparador', async ({ page }) => {
    await page.getByLabel('Comparar NVDA').check()
    await page.getByLabel('Comparar AAPL').check()
    await page.getByRole('link', { name: /Comparar/ }).first().click()
    await expect(page).toHaveURL(/#\/comparar\?t=/)
    await expect(page.getByRole('heading', { name: /Comparar tickers/ })).toBeVisible()
  })

  test('muestra la evidencia histórica y el backtest hacia adelante', async ({ page }) => {
    await expect(page.getByText('Evidencia histórica de cada fuente')).toBeVisible()
    await expect(page.getByText(/Backtest hacia adelante/)).toBeVisible()
    await expect(page.getByText('A 5 ruedas')).toBeVisible()
    await expect(page.getByText('Todos (base)')).toBeVisible()
  })
})
