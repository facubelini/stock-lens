import { test, expect } from './helpers.js'

test.describe('Ficha del ticker', () => {
  test('tiene el link a OpenMarket, el de TradingView, la tarjeta del Super Screener y comparar', async ({ page }) => {
    await page.goto('#/ticker/NVDA')
    await expect(page.getByRole('heading', { name: 'NVDA', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: /OpenMarket/ })).toHaveAttribute('href', 'https://openmarket.xyz/chart/?symbol=NVDA')
    await expect(page.getByRole('link', { name: /TradingView/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Super Screener/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /Comparar/ })).toHaveAttribute('href', /comparar\?t=NVDA/)
  })

  test('la nota personal se guarda y vuelve al recargar', async ({ page }) => {
    await page.goto('#/ticker/NVDA')
    const nota = page.getByLabel('Nota sobre NVDA')
    await nota.fill('Comprar en retroceso a la EMA50')
    await nota.blur()
    await page.reload()
    await expect(page.getByLabel('Nota sobre NVDA')).toHaveValue('Comprar en retroceso a la EMA50')
    // y se ve como 📝 en el Super Screener
    await page.goto('#/super-screener')
    await expect(page.locator('tbody tr', { hasText: 'NVDA' }).getByText('📝')).toBeVisible()
  })

  test('un ticker de Argentina no ofrece OpenMarket', async ({ page }) => {
    await page.goto('#/ticker/YPFD.BA')
    await expect(page.getByRole('link', { name: /OpenMarket/ })).toHaveCount(0)
  })
})

test.describe('Comparar tickers', () => {
  test('compara tres tickers lado a lado con el voto de cada fuente', async ({ page }) => {
    await page.goto('#/comparar?t=NVDA,AAPL,MSFT')
    await expect(page.getByRole('heading', { name: /Comparar tickers/ })).toBeVisible()
    await expect(page.locator('thead th a')).toHaveCount(3)
    for (const fila of ['Puntaje (0-100)', 'Veredicto', 'Warren Score', 'Rotación (RRG)', 'PER']) {
      await expect(page.getByRole('rowheader', { name: fila, exact: true })).toBeVisible()
    }
  })

  test('quitar un ticker actualiza la URL y el máximo es 4', async ({ page }) => {
    await page.goto('#/comparar?t=NVDA,AAPL,MSFT')
    await page.getByRole('button', { name: 'Quitar MSFT' }).click()
    await expect(page).toHaveURL(/t=NVDA(,|%2C)AAPL$/)
    await expect(page.locator('thead th a')).toHaveCount(2)
    await page.goto('#/comparar?t=NVDA,AAPL,MSFT,IFF,SPY')
    await expect(page.locator('thead th a')).toHaveCount(4)
  })

  test('sin tickers pide agregar uno', async ({ page }) => {
    await page.goto('#/comparar')
    await expect(page.getByText('Agregá al menos un ticker')).toBeVisible()
  })
})
