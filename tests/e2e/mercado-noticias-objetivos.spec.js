import { test, expect, fixture } from './helpers.js'

const f1 = (v) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v)

test.describe('Liquidez global', () => {
  test('muestra puntaje, régimen, distancias y el termómetro', async ({ page }) => {
    const liq = fixture('liquidez_global.json')
    await page.goto('#/liquidez')
    await expect(page.getByRole('heading', { name: 'Nivel de liquidez global' })).toBeVisible()
    await expect(page.getByRole('img', { name: /Termómetro de liquidez/ })).toBeVisible()
    await expect(page.getByText(`${liq.regimen.etiqueta} de liquidez`)).toBeVisible()
    await expect(page.getByText(f1(liq.score), { exact: true }).first()).toBeVisible()
    for (const t of ['Puntaje', 'Régimen', 'Al próximo régimen', 'A Neutral']) {
      await expect(page.getByText(t, { exact: true })).toBeVisible()
    }
    for (const b of ['Inundación', 'Expansión', 'Neutral', 'Ajuste', 'Sequía']) {
      await expect(page.getByRole('listitem').filter({ hasText: b }).first()).toBeVisible()
    }
  })

  test('tiene historial, componentes con su z-score y la explicación del cálculo', async ({ page }) => {
    await page.goto('#/liquidez')
    await expect(page.getByRole('img', { name: /Evolución semanal/ })).toBeVisible()
    await expect(page.getByText('Liquidez neta de la Fed', { exact: true })).toBeVisible()
    await expect(page.getByText('VIX', { exact: true })).toBeVisible()
    await expect(page.getByText(/Spread SOFR − IORB/)).toBeVisible()
    await expect(page.getByText('z̄ Estrés = promedio')).toBeHidden()
    await page.getByText('¿Cómo se calcula el puntaje?').click()
    await expect(page.getByText(/z̄ Estrés/).first()).toBeVisible()
    await expect(page.getByText(/solo penaliza, nunca suma/)).toBeVisible()
  })

  test('se llega desde el menú Mercado', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 })
    await page.goto('#/')
    await page.getByRole('button', { name: /Mercado/ }).click()
    await page.getByRole('link', { name: /Liquidez global/ }).click()
    await expect(page).toHaveURL(/#\/liquidez$/)
  })
})

const RSS = (items) => ({ status: 'ok', items })
const NOTICIAS = [
  { title: 'Nvidia stock surges after record earnings beat', link: 'https://example.com/a', pubDate: '2026-12-17 10:00:00', author: 'CNBC' },
  { title: 'Nvidia faces probe over chip exports', link: 'https://example.com/b', pubDate: '2026-12-16 08:00:00', author: 'Reuters' },
  { title: 'AMD and Nvidia compared by analysts', link: 'https://example.com/c', pubDate: '2026-12-15 08:00:00', author: 'FT' },
]

test.describe('Noticias de mis tickers', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api.rss2json.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RSS(NOTICIAS)) }),
    )
  })

  test('sin tickers pide agregar uno', async ({ page }) => {
    await page.goto('#/noticias')
    await expect(page.getByText('Todavía no seguís ningún ticker')).toBeVisible()
  })

  test('agrega un ticker, mezcla las noticias con su sentimiento y guarda la lista', async ({ page }) => {
    await page.goto('#/noticias')
    await page.getByLabel('Búsqueda libre de noticias').fill('nvda')
    await page.locator('main').getByRole('button', { name: 'Agregar', exact: true }).click()
    await expect(page.getByRole('article')).toHaveCount(3)
    // ordenadas de la más nueva a la más vieja
    await expect(page.getByRole('article').first()).toContainText('record earnings beat')
    await expect(page.getByRole('article').first()).toContainText('🟢')
    await expect(page.getByRole('article').nth(1)).toContainText('🔴')

    await page.getByRole('button', { name: /🔴 Negativas/ }).click()
    await expect(page.getByRole('article')).toHaveCount(1)
    await page.getByRole('button', { name: /Todas/ }).click()

    await page.reload()
    await expect(page.getByRole('group', { name: 'Tickers seguidos' })).toContainText('NVDA')
    await expect(page.getByRole('article')).toHaveCount(3)

    await page.getByRole('button', { name: 'Quitar NVDA' }).click()
    await expect(page.getByText('Todavía no seguís ningún ticker')).toBeVisible()
  })

  test('una búsqueda libre se respeta tal cual y no se duplican tickers', async ({ page }) => {
    await page.goto('#/noticias')
    const input = page.getByLabel('Búsqueda libre de noticias')
    await input.fill('bitcoin ETF')
    await page.locator('main').getByRole('button', { name: 'Agregar', exact: true }).click()
    await input.fill('BITCOIN etf')
    await page.locator('main').getByRole('button', { name: 'Agregar', exact: true }).click()
    await expect(page.getByRole('group', { name: 'Tickers seguidos' }).getByRole('button', { name: 'Quitar bitcoin ETF' })).toHaveCount(1)
  })

  test('si el servicio falla avisa qué tickers no pudo traer', async ({ page }) => {
    await page.route('**/api.rss2json.com/**', (route) => route.fulfill({ status: 429, body: 'rate limit' }))
    await page.goto('#/noticias')
    await page.getByLabel('Búsqueda libre de noticias').fill('AAPL')
    await page.locator('main').getByRole('button', { name: 'Agregar', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'No se pudieron traer' })).toContainText('AAPL')
  })
})

test.describe('Precio objetivo', () => {
  test('una acción con analistas muestra su consenso', async ({ page }) => {
    await page.goto('#/ticker/AAPL')
    await expect(page.getByText('Precio objetivo (analistas)')).toBeVisible()
    await expect(page.getByText('Precio objetivo estimado')).toHaveCount(0)
  })

  test('un ETF sin consenso muestra un objetivo estimado, marcado y explicado', async ({ page }) => {
    const it = fixture('price_targets.json').items.SPY
    await page.goto('#/ticker/SPY')
    await expect(page.getByText('Precio objetivo estimado')).toBeVisible()
    await expect(page.getByText(/Estimado: es un ETF sin consenso propio/)).toBeVisible()
    await expect(page.getByText(`${it.cobertura_pct}% del fondo`)).toBeVisible()
  })

  test('en Fundamentales el valor estimado lleva ≈ y el real no', async ({ page }) => {
    await page.goto('#/fundamentales')
    const spy = page.locator('tbody tr', { hasText: 'SPY' })
    await expect(spy.getByText('≈').first()).toBeVisible()
    await expect(page.locator('tbody tr', { hasText: 'AAPL' }).getByText('≈')).toHaveCount(0)
  })
})

test.describe('Fear & Greed cripto', () => {
  test('con dato viejo (sin fuente) se rotula alternative.me, con CMC se rotula CoinMarketCap', async ({ page }) => {
    const base = fixture('mercado_macro.json')
    await page.route('**/data/mercado_macro.json', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...base, fear_greed_cripto: { valor: 71, clasificacion: 'Greed' } }) }),
    )
    await page.goto('#/macro')
    await expect(page.getByText('Cripto (alternative.me)')).toBeVisible()

    await page.route('**/data/mercado_macro.json', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ ...base, fear_greed_cripto: { valor: 5, clasificacion: 'Extreme fear', fuente: 'coinmarketcap' } }),
      }),
    )
    await page.reload()
    await expect(page.getByText('Cripto (CoinMarketCap)')).toBeVisible()
    await expect(page.getByText(/CMC Fear and Greed Index/)).toBeVisible()
  })
})

test.describe('Botón "Actualizar ahora"', () => {
  test('sin token explica cómo configurarlo', async ({ page }) => {
    await page.goto('#/screener')
    await page.getByRole('button', { name: /Actualizar ahora/ }).click()
    await expect(page.getByRole('status')).toContainText('Falta el GitHub token')
  })

  test('con un token sin permiso de Actions muestra qué permiso falta', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('stocklens_gh_pat', 'github_pat_falso'))
    await page.route('https://api.github.com/**', (route) =>
      route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'Resource not accessible by personal access token' }) }),
    )
    await page.goto('#/screener')
    await page.getByRole('button', { name: /Actualizar ahora/ }).click()
    await expect(page.getByRole('status')).toContainText('Actions: Read and write')
    await expect(page.getByRole('button', { name: /Actualizar ahora/ })).toBeEnabled()
  })

  test('dispara el workflow, sigue la corrida y avisa cuando los datos nuevos están publicados', async ({ page }) => {
    await page.clock.install()
    await page.addInitScript(() => sessionStorage.setItem('stocklens_gh_pat', 'github_pat_falso'))
    const meta = fixture('meta.json')
    let metas = 0
    await page.route('**/data/meta.json*', (route) => {
      // El header también lee meta.json (sin ?t=): solo cuentan las lecturas del botón.
      const delBoton = route.request().url().includes('?t=')
      if (delBoton) metas++
      // 1ª lectura del botón (antes de disparar): vieja; después: una fecha nueva.
      const ultima = !delBoton || metas === 1 ? meta.ultima_actualizacion : '2099-01-01T00:00:00-03:00'
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ...meta, ultima_actualizacion: ultima }) })
    })
    let disparos = 0
    await page.route('https://api.github.com/**', (route) => {
      const url = route.request().url()
      if (route.request().method() === 'POST' && url.includes('/dispatches')) {
        disparos++
        return route.fulfill({ status: 204 })
      }
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          workflow_runs: [{ id: 1, status: 'completed', conclusion: 'success', created_at: new Date(Date.now() + 1000).toISOString(), html_url: 'https://github.com/x/y/actions/runs/1' }],
        }),
      })
    })
    await page.goto('#/screener')
    await page.getByRole('button', { name: /Actualizar ahora/ }).click()
    await expect(page.getByRole('button', { name: /Actualizando/ })).toBeDisabled()
    for (let i = 0; i < 6; i++) await page.clock.runFor(16_000)
    await expect(page.getByRole('status')).toContainText('Datos nuevos publicados')
    await expect(page.getByRole('button', { name: 'Recargar' })).toBeVisible()
    expect(disparos).toBe(1)
  })
})
