// Genera tests/e2e/fixtures/* a partir de public/data (datos reales, recortados a
// unos pocos tickers) para que los tests e2e sean chicos y deterministas.
// Se corre a mano cuando cambia la forma de los datos:  node tests/e2e/make-fixtures.mjs
// (necesita public/data: `npm run datos`). Los fixtures se commitean.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const src = join(raiz, 'public', 'data')
const out = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
mkdirSync(out, { recursive: true })

const TICKERS = ['NVDA', 'AAPL', 'MSFT', 'IFF', 'SPY', 'USO']
const T = new Set(TICKERS)
const leer = (n) => JSON.parse(readFileSync(join(src, n), 'utf8'))
const guardar = (n, d) => writeFileSync(join(out, n), JSON.stringify(d))
const porLista = (d, fn) => (Array.isArray(d) ? fn(d) : { ...d, acciones: fn(d.acciones) })
const filtra = (arr) => arr.filter((x) => T.has(x.ticker))

for (const n of ['listado.json', 'medias.json', 'fundamentales.json', 'screener.json', 'scanner_setups.json']) {
  guardar(n, porLista(leer(n), filtra))
}
const w = leer('warren_score.json')
guardar('warren_score.json', { ...w, tickers: filtra(w.tickers) })
const r = leer('rotacion.json')
guardar('rotacion.json', { ...r, acciones: filtra(r.acciones), etfs: [], recien_a_lideres: [], aceleracion_inusual: [] })
const s = leer('senales.json')
const recorta = (o) => (Array.isArray(o) ? filtra(o) : Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, recorta(v)])))
guardar('senales.json', { ...s, ema200: recorta(s.ema200), vcp: filtra(s.vcp), rsi_semanal: recorta(s.rsi_semanal), sesiones_volumen: [] })
const f = leer('figuras.json')
guardar('figuras.json', { ...f, figuras: filtra(f.figuras) })
guardar('meta.json', { ...leer('meta.json'), tickers_invalidos: [], tickers_descartados: [] })
guardar('mercado_macro.json', leer('mercado_macro.json'))
guardar('comparables.json', [])
// Liquidez global y precios objetivo estimados (solo los tickers de prueba).
guardar('liquidez_global.json', leer('liquidez_global.json'))
const pt = leer('price_targets.json')
guardar('price_targets.json', { ...pt, items: Object.fromEntries(Object.entries(pt.items).filter(([k]) => T.has(k))) })
for (const n of ['backtest_score.json', 'backtest_screener.json', 'backtest_senales.json', 'senales_seguimiento.json']) {
  if (existsSync(join(src, n))) guardar(n, leer(n))
}

// Historial y backtest del Super Screener: sintéticos y deterministas (12 días).
const fechas = Array.from({ length: 12 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)
const sube = (a, b) => fechas.map((_, i) => Math.round((a + ((b - a) * i) / 11) * 10) / 10)
guardar('super_historial.json', {
  actualizado: '2026-11-12T12:00:00-03:00',
  fechas,
  tickers: { NVDA: { p: sube(60, 84) }, AAPL: { p: sube(80, 70) }, MSFT: { p: sube(70, 80) } },
})
const grupo = (n, media) => ({ n, media, mediana: media, pct_positivos: 55, exceso_medio: 0.4 })
const vacio = { n: 0, media: null, mediana: null, pct_positivos: null, exceso_medio: null }
const res = { grupos: { 'Compra fuerte': grupo(30, 1.8), Compra: grupo(50, 0.9), Neutral: grupo(80, 0.4), Evitar: vacio }, base: grupo(160, 0.6), correlacion: 0.12 }
guardar('backtest_super.json', {
  actualizado: '2026-11-12T12:00:00-03:00',
  dias_historial: 12,
  primera_fecha: fechas[0],
  ultima_fecha: fechas[11],
  horizontes: [5, 10, 20],
  benchmark: 'SPY',
  resultados: { 5: res, 10: { ...res, base: vacio }, 20: { ...res, base: vacio } },
  metodologia: 'fixture',
})
console.log('Fixtures escritos en', out)
