import { describe, it, expect } from 'vitest'
import { armarSuperScreener, etiquetaPuntaje, votoWarren, votoScanner, votoRotacion, votoFiguras } from '../../src/lib/superScreener'
import { diasHasta, textoDias } from '../../src/lib/earnings'

const screener = (v) => ({ ticker: 'AAA', diario: { verdict: v }, semanal: { verdict: v }, mensual: { verdict: v } })

describe('votos individuales', () => {
  it('warren: score alto vota compra, gate EMA200 lo frena', () => {
    expect(votoWarren({ datos_suficientes: true, total_score: 80 }).voto).toBe(1)
    expect(votoWarren({ datos_suficientes: true, total_score: 80, caps: ['gate_ema200'] }).voto).toBe(-0.5)
    expect(votoWarren({ datos_suficientes: false, total_score: 80 })).toBeNull()
  })
  it('scanner: BUY > NEAR > OK, sin dato -> null', () => {
    expect(votoScanner({ status_global: 'BUY_BOTH' }).voto).toBe(1)
    expect(votoScanner({ status_global: 'NEAR_CORTO' }).voto).toBe(0.25)
    expect(votoScanner({ status_global: 'OK' }).voto).toBe(0)
    expect(votoScanner(null)).toBeNull()
  })
  it('rotacion: liderando suma, rezagando resta', () => {
    expect(votoRotacion({ ticker: 'A', cuadrante: 'liderando' }).voto).toBe(1)
    expect(votoRotacion({ ticker: 'A', cuadrante: 'rezagando' }).voto).toBe(-1)
  })
  it('figuras: una figura bajista confirmada resta', () => {
    expect(votoFiguras([{ tipo: 'doble_techo', estado: 'Rompió y confirmó' }]).voto).toBe(-1)
    expect(votoFiguras([{ tipo: 'doble_piso', estado: 'Rompió y confirmó' }]).voto).toBe(1)
    expect(votoFiguras([])).toBeNull()
  })
})

describe('armarSuperScreener', () => {
  it('todas las fuentes en compra -> puntaje alto; en venta -> bajo', () => {
    const buy = armarSuperScreener({
      listadoRows: [{ ticker: 'AAA', nombre: 'A' }],
      screenerRows: [screener('COMPRA')],
      warrenRows: [{ ticker: 'AAA', datos_suficientes: true, total_score: 85 }],
      rotacion: { acciones: [{ ticker: 'AAA', cuadrante: 'liderando' }] },
      senales: { vcp: [{ ticker: 'AAA', estado: 'Armado' }] },
      scannerRows: [{ ticker: 'AAA', status_global: 'BUY_BOTH' }],
    })[0]
    expect(buy.puntaje).toBeGreaterThanOrEqual(75)
    expect(buy.etiqueta).toBe('Compra fuerte')
    expect(buy.aFavor).toBeGreaterThanOrEqual(5)

    const sell = armarSuperScreener({
      listadoRows: [{ ticker: 'AAA' }],
      screenerRows: [screener('VENTA')],
      warrenRows: [{ ticker: 'AAA', datos_suficientes: true, total_score: 10 }],
      rotacion: { acciones: [{ ticker: 'AAA', cuadrante: 'rezagando' }] },
    })[0]
    expect(sell.puntaje).toBeLessThan(42)
    expect(sell.etiqueta).toBe('Evitar')
  })
  it('las fuentes sin datos no cuentan en contra, y con <3 fuentes no hay veredicto', () => {
    const r = armarSuperScreener({ listadoRows: [{ ticker: 'ZZZ' }], warrenRows: [{ ticker: 'ZZZ', datos_suficientes: true, total_score: 90 }] })[0]
    expect(r.opinan).toBeLessThan(3)
    expect(r.etiqueta).toBe('Sin datos')
  })
  it('ordena por puntaje descendente', () => {
    const rows = armarSuperScreener({
      listadoRows: [{ ticker: 'AAA' }, { ticker: 'BBB' }],
      screenerRows: [screener('VENTA'), { ...screener('COMPRA'), ticker: 'BBB' }],
      warrenRows: [{ ticker: 'AAA', datos_suficientes: true, total_score: 10 }, { ticker: 'BBB', datos_suficientes: true, total_score: 90 }],
      rotacion: { acciones: [{ ticker: 'AAA', cuadrante: 'rezagando' }, { ticker: 'BBB', cuadrante: 'liderando' }] },
    })
    expect(rows.map((x) => x.ticker)).toEqual(['BBB', 'AAA'])
  })
})

describe('etiquetaPuntaje', () => {
  it('cortes', () => {
    expect(etiquetaPuntaje(80)).toBe('Compra fuerte')
    expect(etiquetaPuntaje(65)).toBe('Compra')
    expect(etiquetaPuntaje(50)).toBe('Neutral')
    expect(etiquetaPuntaje(20)).toBe('Evitar')
    expect(etiquetaPuntaje(null)).toBe('Sin datos')
  })
})

describe('earnings', () => {
  it('diasHasta / textoDias', () => {
    expect(diasHasta('2026-12-11', '2026-12-10')).toBe(1)
    expect(diasHasta('2026-12-10', '2026-12-10')).toBe(0)
    expect(diasHasta('2026-12-09', '2026-12-10')).toBe(-1)
    expect(diasHasta(null)).toBeNull()
    expect(textoDias(1)).toBe('mañana')
    expect(textoDias(3)).toBe('en 3 días')
  })
})

import { ajusteMercado, pesosEfectivos, FUENTES } from '../../src/lib/superScreener'

describe('ajusteMercado y pesos', () => {
  it('endurece los cortes según el régimen', () => {
    expect(ajusteMercado({ score: 70, max: 100 })).toMatchObject({ ajuste: 0, nivel: 'favorable' })
    expect(ajusteMercado({ score: 52.6, max: 100 })).toMatchObject({ ajuste: 4, nivel: 'mixto' })
    expect(ajusteMercado({ score: 20, max: 100 })).toMatchObject({ ajuste: 8, nivel: 'defensivo' })
    expect(ajusteMercado(undefined).nivel).toBeNull()
  })
  it('el ajuste sube el corte de Compra, no el de Neutral', () => {
    expect(etiquetaPuntaje(64, 0)).toBe('Compra')
    expect(etiquetaPuntaje(64, 4)).toBe('Neutral')
    expect(etiquetaPuntaje(80, 4)).toBe('Compra fuerte')
    expect(etiquetaPuntaje(80, 8)).toBe('Compra')
  })
  it('pesos del usuario pisan los de fábrica y cambian el puntaje', () => {
    const base = { listadoRows: [{ ticker: 'AAA' }], screenerRows: [screener('COMPRA')], warrenRows: [{ ticker: 'AAA', datos_suficientes: true, total_score: 10 }], rotacion: { acciones: [{ ticker: 'AAA', cuadrante: 'liderando' }] } }
    const normal = armarSuperScreener(base)[0].puntaje
    const sinWarren = armarSuperScreener({ ...base, pesos: { warren: 0 } })[0].puntaje
    expect(sinWarren).toBeGreaterThan(normal)
    expect(pesosEfectivos({ warren: 0 }).warren).toBe(0)
    expect(pesosEfectivos({}).screener).toBe(FUENTES[0].peso)
  })
})
