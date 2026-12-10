// Historial diario del puntaje del Super Screener + backtest "hacia adelante".
//
// Por qué hacia adelante y no hacia atrás: el puntaje junta 7 fuentes y varias
// (rotación, figuras, scanner) no guardan su estado de días pasados, así que
// reconstruirlo sería inventar datos. En cambio, cada corrida del pipeline
// guarda el puntaje de hoy y el cierre; con los días acumulados se mide qué
// rindió cada grupo (Compra fuerte, Compra, Neutral, Evitar) N ruedas después.
// Al principio no hay muestras: el backtest se va llenando solo con los días.
//
// Estado compacto (alineado por índice de fecha):
//   { version: 1, fechas: ['2026-10-01', ...],
//     tickers: { AAPL: { p: [puntaje|null, ...], c: [cierre|null, ...] } } }

import { etiquetaPuntaje } from './superScreener'

export const MAX_DIAS = 400
export const HORIZONTES = [5, 10, 20]

export function estadoVacio() {
  return { version: 1, fechas: [], tickers: {} }
}

const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10)
const r4 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000)

/**
 * Agrega (o pisa, si ya hay una corrida de ese día) el snapshot de `fecha`.
 * `filas`: salida de armarSuperScreener (con puntaje y opinan).
 * `precios`: Map ticker → cierre. Devuelve un estado NUEVO (no muta).
 */
export function agregarSnapshot(estado, fecha, filas, precios) {
  const fechas = [...estado.fechas]
  const tickers = {}
  for (const [t, v] of Object.entries(estado.tickers)) tickers[t] = { p: [...v.p], c: [...v.c] }

  let idx = fechas.indexOf(fecha)
  if (idx === -1) {
    // Una fecha anterior a la última no se inserta en el medio: se ignora.
    if (fechas.length && fecha < fechas[fechas.length - 1]) return estado
    fechas.push(fecha)
    idx = fechas.length - 1
    for (const v of Object.values(tickers)) {
      v.p.push(null)
      v.c.push(null)
    }
  }

  const vistos = new Set()
  for (const f of filas) {
    if (!f?.ticker) continue
    vistos.add(f.ticker)
    if (!tickers[f.ticker]) {
      tickers[f.ticker] = { p: new Array(fechas.length).fill(null), c: new Array(fechas.length).fill(null) }
    }
    tickers[f.ticker].p[idx] = f.opinan >= 3 ? r1(f.puntaje) : null
    tickers[f.ticker].c[idx] = r4(precios?.get?.(f.ticker) ?? null)
  }
  for (const [t, v] of Object.entries(tickers)) {
    if (!vistos.has(t)) {
      v.p[idx] = null
      v.c[idx] = null
    }
  }

  // Tope de días: se descartan los más viejos y los tickers que quedaron vacíos.
  if (fechas.length > MAX_DIAS) {
    const corte = fechas.length - MAX_DIAS
    fechas.splice(0, corte)
    for (const [t, v] of Object.entries(tickers)) {
      v.p.splice(0, corte)
      v.c.splice(0, corte)
      if (!v.p.some((x) => x != null) && !v.c.some((x) => x != null)) delete tickers[t]
    }
  }
  return { version: 1, fechas, tickers }
}

// --- Backtest ---------------------------------------------------------------

const GRUPOS = ['Compra fuerte', 'Compra', 'Neutral', 'Evitar']

function mediana(arr) {
  if (!arr.length) return null
  const s = [...arr].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function stats(rets, excesos) {
  const n = rets.length
  if (!n) return { n: 0, media: null, mediana: null, pct_positivos: null, exceso_medio: null }
  const media = rets.reduce((a, b) => a + b, 0) / n
  const ex = excesos.filter((x) => x != null)
  return {
    n,
    media: Math.round(media * 100) / 100,
    mediana: Math.round(mediana(rets) * 100) / 100,
    pct_positivos: Math.round((rets.filter((x) => x > 0).length / n) * 1000) / 10,
    exceso_medio: ex.length ? Math.round((ex.reduce((a, b) => a + b, 0) / ex.length) * 100) / 100 : null,
  }
}

function pearson(xs, ys) {
  const n = xs.length
  if (n < 10) return null
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) ** 2
    syy += (ys[i] - my) ** 2
  }
  if (sxx === 0 || syy === 0) return null
  return Math.round((sxy / Math.sqrt(sxx * syy)) * 1000) / 1000
}

/**
 * Qué rindió cada grupo `h` ruedas después de recibir su puntaje.
 * Entrada = cierre del día del snapshot (no la apertura siguiente); el exceso
 * es contra SPY en la misma ventana si SPY está en el historial.
 * Las ventanas se superponen entre días: las muestras NO son independientes,
 * así que n grande no equivale a evidencia fuerte.
 */
export function calcularBacktest(estado, horizontes = HORIZONTES, benchmark = 'SPY') {
  const nDias = estado.fechas.length
  const spy = estado.tickers[benchmark]
  const resultados = {}
  for (const h of horizontes) {
    const porGrupo = Object.fromEntries(GRUPOS.map((g) => [g, { rets: [], ex: [] }]))
    const todos = { rets: [], ex: [] }
    const xs = []
    const ys = []
    for (const [t, v] of Object.entries(estado.tickers)) {
      if (t === benchmark) continue
      for (let i = 0; i + h < nDias; i++) {
        const p = v.p[i]
        const c0 = v.c[i]
        const c1 = v.c[i + h]
        if (p == null || !c0 || !c1) continue
        const ret = (c1 / c0 - 1) * 100
        let ex = null
        if (spy?.c[i] && spy?.c[i + h]) ex = ret - (spy.c[i + h] / spy.c[i] - 1) * 100
        const g = etiquetaPuntaje(p)
        porGrupo[g].rets.push(ret)
        porGrupo[g].ex.push(ex)
        todos.rets.push(ret)
        todos.ex.push(ex)
        xs.push(p)
        ys.push(ret)
      }
    }
    resultados[h] = {
      grupos: Object.fromEntries(GRUPOS.map((g) => [g, stats(porGrupo[g].rets, porGrupo[g].ex)])),
      base: stats(todos.rets, todos.ex),
      correlacion: pearson(xs, ys),
    }
  }
  return {
    dias_historial: nDias,
    primera_fecha: estado.fechas[0] ?? null,
    ultima_fecha: estado.fechas[nDias - 1] ?? null,
    horizontes,
    benchmark: spy ? benchmark : null,
    resultados,
  }
}

// --- Lectura para la UI --------------------------------------------------------

/** Evolución reciente del puntaje de un ticker, o null si no hay historial. */
export function tendenciaPuntaje(estado, ticker, dias = 5, serieMax = 30) {
  const v = estado?.tickers?.[ticker]
  if (!v) return null
  const n = v.p.length
  const serie = v.p.slice(-serieMax).filter((x) => x != null)
  const actual = v.p[n - 1] ?? null
  if (actual == null) return serie.length ? { actual: null, previo: null, delta: null, serie, diasEnCompra: 0 } : null
  const previo = n - 1 - dias >= 0 ? v.p[n - 1 - dias] : null
  let diasEnCompra = 0
  for (let i = n - 1; i >= 0; i--) {
    if (v.p[i] != null && v.p[i] >= 62) diasEnCompra++
    else break
  }
  return { actual, previo, delta: previo != null ? Math.round((actual - previo) * 10) / 10 : null, serie, diasEnCompra }
}
