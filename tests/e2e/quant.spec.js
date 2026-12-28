import { test, expect } from './helpers.js'

test('Quant se abre desde Radar y permite explicar, filtrar y comparar', async ({page})=>{
  await page.goto('#/')
  await page.getByRole('button',{name:'Radar',exact:true}).click()
  await page.getByRole('link',{name:'Quant multifactor',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Quant multifactor',exact:true})).toBeVisible()
  await expect(page.locator('.q-row')).toHaveCount(2)
  await page.getByLabel('Buscar en Quant').fill('MU')
  await expect(page.locator('.q-row')).toHaveCount(1)
  await page.locator('.q-row-summary').click()
  await expect(page.getByText('Percentil favorable')).toBeVisible()
  await expect(page.getByRole('link',{name:'Ver ficha completa →'})).toHaveAttribute('href',/ticker\/MU$/)
  await page.getByRole('button',{name:/ETF\/vehículo/}).click()
  await page.getByRole('button',{name:'Restablecer'}).click()
  await expect(page.locator('.q-row')).toHaveCount(1)
  await page.getByLabel('Tramo de backtest').selectOption('late')
  await expect(page.getByRole('heading',{name:'Prueba histórica de cartera'})).toBeVisible()
})
