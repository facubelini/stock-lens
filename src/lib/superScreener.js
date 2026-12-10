// Super Screener Consolidado: junta el veredicto de cada screener del sitio en
// UN solo puntaje por ticker. No calcula indicadores nuevos: cada fuente ya
// publicada vota por separado y los votos se promedian con un peso.
//
// Cada fuente devuelve un voto entre -1 y +1 (o null si no tiene datos de ese
// ticker, y entonces NO cuenta ni a favor ni en contra):
//    +1  compra · +0.5 cerca/parcial · 0 neutral · -1 venta/en contra
//
// Puntaje (0-100) = 50 + 50 × (Σ peso × voto) / (Σ peso de las fuentes con dato)
// Coincidencias = cuántas fuentes dan compra (voto ≥ 0.5) sobre las que opinan.

import { TIMEFRAMES, tieneSenal, prioridadScreener, PESO_VERDICT, PESO_TF } from './screenerEstilos'
import { calcularScore, CORTES_SCORE } from './score'
import { BAJISTA_TIPO, NOMBRE_TIPO } from './figuras'
import { VCP_ESTADOS_GATILLO } from './candidatos'

export const FUENTES = [
  { clave: 'screener', label: 'Screener técnico', peso: 1.5, ruta: '/screener' },
  { clave: 'warren', label: 'Warren Score', peso: 1.5, ruta: '/warren-score' },
  { clave: 'rotacion', label: 'Rotación (RRG)', peso: 1, ruta: '/rotacion' },
  { clave: 'senales', label: 'Señales (VCP/EMA200/RSI sem.)', peso: 1.25, ruta: '/senales' },
  { clave: 'scanner', label: 'Scanner de setups', peso: 1, ruta: '/scanner' },
  { clave: 'figuras', label: 'Figuras chartistas', peso: 0.75, ruta: '/figuras-chartistas' },
  { clave: 'score', label: 'Score del listado', peso: 1, ruta: '/' },
]

export const CORTES_SUPER = { fuerte: 75, compra: 62, neutral: 42 }

export function etiquetaPuntaje(p) {
  if (p == null) return 'Sin datos'
  if (p >= CORTES_SUPER.fuerte) return 'Compra fuerte'
  if (p >= CORTES_SUPER.compra) return 'Compra'
  if (p >= CORTES_SUPER.neutral) return 'Neutral'
  return 'Evitar'
}

function porTicker(arr) {
  const m = new Map()
  for (const r of arr ?? []) if (r?.ticker && !m.has(r.ticker)) m.set(r.ticker, r)
  return m
}

// --- Un voto por fuente. Devuelven { voto, detalle } o null ---------------

export function votoScreener(fila) {
  if (!fila) return null
  const pr = prioridadScreener(fila)
  // Máximo teórico: 3 temporalidades en COMPRA; mínimo: 3 en VENTA.
  const max = PESO_VERDICT.COMPRA * TIMEFRAMES.reduce((a, t) => a + PESO_TF[t.key], 0)
  const min = PESO_VERDICT.VENTA * TIMEFRAMES.reduce((a, t) => a + PESO_TF[t.key], 0)
  const voto = pr >= 0 ? Math.min(1, pr / (max * 0.6)) : Math.max(-1, pr / Math.abs(min * 0.6))
  const resumen = TIMEFRAMES.map(({ key, label }) => `${label[0]}:${fila[key]?.verdict ?? '—'}`).join(' ')
  return { voto, detalle: resumen, ok: TIMEFRAMES.some(({ key }) => tieneSenal(fila[key])) }
}

export function votoWarren(w) {
  if (!w || !w.datos_suficientes || w.total_score == null) return null
  const s = w.total_score
  let voto = s >= 70 ? 1 : s >= 55 ? 0.5 : s >= 40 ? 0 : -1
  const gateFalla = (w.caps ?? []).some((c) => c === 'gate_ema200' || c === 'sin_52w')
  if (gateFalla) voto = Math.min(voto, -0.5)
  return { voto, detalle: `${Math.round(s * 10) / 10}/100${w.stage?.label ? ` · ${w.stage.label}` : ''}${gateFalla ? ' · bajo EMA200' : ''}` }
}

const CUAD = { liderando: 1, recuperando: 0.25, debilitando: -0.5, rezagando: -1 }
export function votoRotacion(r, recienALideres, aceleracion) {
  if (!r) return null
  let voto = CUAD[r.cuadrante] ?? 0
  const extra = recienALideres?.has(r.ticker) || aceleracion?.has(r.ticker)
  if (extra) voto = Math.min(1, voto + 0.5)
  return { voto, detalle: `${r.cuadrante ?? '—'}${r.rs_score != null ? ` · RS ${Math.round(r.rs_score)}` : ''}${extra ? ' · acelerando' : ''}` }
}

export function votoSenales(ticker, ctx) {
  const gat = []
  const vcp = ctx.vcpPorTicker.get(ticker)
  if (vcp && VCP_ESTADOS_GATILLO.has(vcp.estado)) gat.push('VCP')
  const e = ctx.senales.ema200 ?? {}
  const hay = (lista, max) => (lista ?? []).some((r) => r.ticker === ticker && r.hace <= max)
  if (hay(e.diario?.rebote, 10) || hay(e.diario?.cruce, 10)) gat.push('EMA200 d')
  if (hay(e.semanal?.rebote, 4) || hay(e.semanal?.cruce, 4)) gat.push('EMA200 s')
  if ((ctx.senales.rsi_semanal?.alcista ?? []).some((r) => r.ticker === ticker)) gat.push('RSI sem.')
  // Ninguna señal alcista no es "en contra": simplemente no hay gatillo hoy.
  if (!gat.length) return { voto: 0, detalle: 'sin gatillo hoy' }
  return { voto: Math.min(1, 0.5 + 0.25 * (gat.length - 1) + (gat.length === 1 ? 0 : 0.25)), detalle: gat.join(' + ') }
}

export function votoScanner(fila) {
  if (!fila) return null
  const g = fila.status_global
  const mapa = { BUY_BOTH: 1, BUY_CORTO: 0.75, BUY_LARGO: 0.75, NEAR_BOTH: 0.5, NEAR_CORTO: 0.25, NEAR_LARGO: 0.25, OK: 0 }
  if (!(g in mapa)) return null
  return { voto: mapa[g], detalle: g.replace('_', ' ') }
}

export function votoFiguras(lista) {
  if (!lista?.length) return null
  let mejor = null
  for (const f of lista) {
    const bajista = BAJISTA_TIPO[f.tipo]
    let v = 0
    if (f.estado === 'Recién rompió' || f.estado === 'Rompió y confirmó') v = 1
    else if (f.estado === 'Formándose') v = 0.25
    else if (f.estado === 'Rompió sin confirmar') v = 0.4
    else v = 0 // falló: sin información útil
    if (bajista) v = -v
    if (!mejor || Math.abs(v) > Math.abs(mejor.v)) mejor = { v, f }
  }
  if (!mejor) return null
  return { voto: mejor.v, detalle: `${NOMBRE_TIPO[mejor.f.tipo] ?? mejor.f.tipo} · ${mejor.f.estado}` }
}

export function votoScoreListado(fila) {
  if (!fila) return null
  const r = calcularScore(fila)
  if (r?.score == null) return null
  const s = r.score
  const voto = s >= CORTES_SCORE.favorable ? 1 : s >= 55 ? 0.5 : s >= CORTES_SCORE.neutral ? 0 : -1
  return { voto, detalle: `${Math.round(s)}/100` }
}

/**
 * Arma una fila por ticker con el voto de cada fuente y el puntaje final.
 * Recibe los datos ya parseados de cada JSON (los que falten se ignoran).
 */
export function armarSuperScreener({
  listadoRows = [],
  screenerRows = [],
  warrenRows = [],
  rotacion = {},
  senales = {},
  scannerRows = [],
  figuras = [],
} = {}) {
  const screenerPorTicker = porTicker(screenerRows)
  const warrenPorTicker = porTicker(warrenRows)
  const rotPorTicker = porTicker(rotacion.acciones)
  const recien = new Set((rotacion.recien_a_lideres ?? []).map((x) => (typeof x === 'string' ? x : x?.ticker)))
  const acel = new Set((rotacion.aceleracion_inusual ?? []).map((x) => (typeof x === 'string' ? x : x?.ticker)))
  const scannerPorTicker = porTicker(scannerRows)
  const ctxSen = { vcpPorTicker: porTicker(senales.vcp), senales: { ema200: {}, rsi_semanal: {}, ...senales } }
  const figPorTicker = new Map()
  for (const f of figuras ?? []) {
    if (!figPorTicker.has(f.ticker)) figPorTicker.set(f.ticker, [])
    figPorTicker.get(f.ticker).push(f)
  }

  const universo = new Map()
  for (const r of listadoRows) universo.set(r.ticker, r)
  for (const r of screenerRows) if (!universo.has(r.ticker)) universo.set(r.ticker, r)

  const filas = []
  for (const [ticker, base] of universo) {
    const votos = {
      screener: votoScreener(screenerPorTicker.get(ticker)),
      warren: votoWarren(warrenPorTicker.get(ticker)),
      rotacion: votoRotacion(rotPorTicker.get(ticker), recien, acel),
      senales: screenerPorTicker.has(ticker) || warrenPorTicker.has(ticker) ? votoSenales(ticker, ctxSen) : null,
      scanner: votoScanner(scannerPorTicker.get(ticker)),
      figuras: votoFiguras(figPorTicker.get(ticker)),
      score: votoScoreListado(base),
    }
    let suma = 0
    let pesos = 0
    let aFavor = 0
    let opinan = 0
    let enContra = 0
    for (const f of FUENTES) {
      const v = votos[f.clave]
      if (!v) continue
      suma += f.peso * v.voto
      pesos += f.peso
      opinan++
      if (v.voto >= 0.5) aFavor++
      if (v.voto <= -0.5) enContra++
    }
    const puntaje = pesos > 0 ? Math.round((50 + (50 * suma) / pesos) * 10) / 10 : null
    filas.push({
      ticker,
      nombre: base.nombre ?? screenerPorTicker.get(ticker)?.nombre,
      industria: base.industria ?? screenerPorTicker.get(ticker)?.industria,
      pais: base.pais,
      votos,
      puntaje,
      aFavor,
      enContra,
      opinan,
      etiqueta: etiquetaPuntaje(opinan >= 3 ? puntaje : null),
    })
  }
  filas.sort((a, b) => (b.puntaje ?? -1) - (a.puntaje ?? -1) || b.aFavor - a.aFavor)
  return filas
}
