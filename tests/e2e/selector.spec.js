import {test,expect} from './helpers.js'
test('Selector integral ejecuta filtros, explica descartes y permite modo swing',async({page})=>{
 const date='2026-12-24',c=Array.from({length:160},(_,i)=>35+i*.37)
 c.push(120,106,103,100.2,99.5,100.2,99.8,100.5,99.5,100.4,99.8,100.4,99.7,100.3,100.1,100.6,100.3,100.1,100.5,101)
 const tickers=['SPY','OK','FAIL']
 const latest={close:101,values:[80,90,98,55,1,1,1,99.5,120],eligible:true,previous:[false,false,false]}
 const rows=['OK','FAIL'].map(ticker=>({ticker,cedear:ticker,name:'Empresa '+ticker,sector:'Industrials',type:'Acción/ADR',score:ticker==='OK'?95:65,signal:ticker==='OK'?'Candidato':'Vigilar',coverage:95,factors:Object.fromEntries(['Valoración','Calidad','Crecimiento'].map(k=>[k,{score:85}])),metrics:['ey','fy','rev','eps','opm','debt'].map(key=>({key,value:10,percentile:80}))}))
 const files={'quant.json':{rows,date,daily:true,universe:2},'radar.json':{date,inputs:Object.fromEntries(tickers.map(t=>[t,{parcial:false,radarCurrency:'USD',radar:{shares:100,priorShares:100}}])),latest:{OK:latest,FAIL:{...latest,values:[120,90,98,55,1,1,1,99.5,120]}}},
 'listado.json':{acciones:tickers.map(ticker=>({ticker,nombre:ticker,spark:c,vol_ratio:1.3,vol_fecha:date}))},
 'fundamentales.json':tickers.map(ticker=>({ticker,moneda:'USD',proximo_earnings:{fecha:'2027-02-01'}})),'medias.json':[]}
 await page.route('**/data/**',route=>{const n=new URL(route.request().url()).pathname.split('/data/')[1];return Object.hasOwn(files,n)?route.fulfill({json:files[n]}):route.fallback()})
 await page.goto('#/radar/selector')
 await expect(page.getByRole('heading',{name:'Selector integral'})).toBeVisible()
 await expect(page.getByText('Listo para analizar')).toBeVisible()
 await page.getByRole('button',{name:'Ejecutar análisis'}).click()
 await expect(page.getByRole('heading',{name:'2. Resultado del filtro'})).toBeVisible()
 await expect(page.locator('.si-asset')).toHaveCount(1)
 await page.locator('.si-asset > summary').click()
 await expect(page.getByText('Antes de operar: verificaciones pendientes')).toBeVisible()
 await page.getByLabel('Riesgo máximo USD').fill('50')
 await expect(page.getByText(/pérdida máxima teórica/)).toBeVisible()
 await page.getByLabel('Estado del filtro').selectOption('failed')
 await expect(page.locator('.si-asset')).toHaveCount(1)
 await page.locator('.si-asset > summary').click()
 await expect(page.locator('.si-asset .si-steps').getByText('4. Confluencia técnica',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Trading (5–20 ruedas)'}).click()
 await expect(page.getByText('Listo para analizar')).toBeVisible()
 await page.getByRole('button',{name:'Ejecutar análisis'}).click()
 await expect(page.getByRole('heading',{name:'2. Resultado del filtro'})).toBeVisible()
})
