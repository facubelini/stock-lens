import { describe, it, expect } from 'vitest'
import { estadoVacio, agregarSnapshot, calcularBacktest, tendenciaPuntaje, MAX_DIAS } from '../../src/lib/superHistorial'

const fila = (ticker, puntaje, opinan = 5) => ({ ticker, puntaje, opinan })
const precios = (o) => new Map(Object.entries(o))

describe('agregarSnapshot', () => {
  it('agrega días, pisa el mismo día y rellena tickers nuevos con null', () => {
    let e = agregarSnapshot(estadoVacio(), '2026-01-01', [fila('A', 80)], precios({ A: 10 }))
    e = agregarSnapshot(e, '2026-01-01', [fila('A', 82)], precios({ A: 10.5 })) // misma fecha: pisa
    expect(e.fechas).toEqual(['2026-01-01'])
    expect(e.tickers.A.p).toEqual([82])
    e = agregarSnapshot(e, '2026-01-02', [fila('A', 70), fila('B', 50)], precios({ A: 11, B: 5 }))
    expect(e.tickers.B.p).toEqual([null, 50])
    expect(e.tickers.A.c).toEqual([10.5, 11])
  })
  it('ticker ausente hoy queda en null; puntaje con <3 fuentes queda null', () => {
    let e = agregarSnapshot(estadoVacio(), '2026-01-01', [fila('A', 80), fila('B', 60)], precios({ A: 1, B: 1 }))
    e = agregarSnapshot(e, '2026-01-02', [fila('A', 80, 2)], precios({ A: 1 }))
    expect(e.tickers.A.p).toEqual([80, null])
    expect(e.tickers.B.p).toEqual([60, null])
  })
  it('ignora fechas anteriores a la última y respeta el tope', () => {
    let e = agregarSnapshot(estadoVacio(), '2026-01-05', [fila('A', 80)], precios({ A: 1 }))
    expect(agregarSnapshot(e, '2026-01-01', [fila('A', 10)], precios({ A: 1 }))).toBe(e)
    let g = estadoVacio()
    for (let i = 0; i < MAX_DIAS + 5; i++) g = agregarSnapshot(g, `2026-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`.replace('2026', String(2000 + Math.floor(i / 336))), [fila('A', 50)], precios({ A: 1 }))
    expect(g.fechas.length).toBe(MAX_DIAS)
  })
})

describe('calcularBacktest', () => {
  it('mide el retorno a h ruedas por grupo y el exceso vs SPY', () => {
    // 7 días: A (puntaje alto) sube 10% en 5 días, B (puntaje bajo) cae 10%, SPY +2%.
    let e = estadoVacio()
    const n = 7
    for (let i = 0; i < n; i++) {
      e = agregarSnapshot(
        e,
        `2026-01-0${i + 1}`,
        [fila('A', 85), fila('B', 20), fila('SPY', 50)],
        precios({ A: i >= 5 ? 110 : 100, B: i >= 5 ? 90 : 100, SPY: i >= 5 ? 102 : 100 }),
      )
    }
    const bt = calcularBacktest(e, [5])
    const r = bt.resultados[5]
    expect(r.grupos['Compra fuerte'].media).toBeCloseTo(10, 1)
    expect(r.grupos['Compra fuerte'].exceso_medio).toBeCloseTo(8, 1)
    expect(r.grupos.Evitar.media).toBeCloseTo(-10, 1)
    expect(r.grupos.Compra.n).toBe(0)
    expect(bt.benchmark).toBe('SPY')
    expect(bt.dias_historial).toBe(7)
  })
  it('sin días suficientes no hay muestras', () => {
    const e = agregarSnapshot(estadoVacio(), '2026-01-01', [fila('A', 80)], precios({ A: 1 }))
    const bt = calcularBacktest(e, [5])
    expect(bt.resultados[5].base.n).toBe(0)
    expect(bt.resultados[5].correlacion).toBeNull()
  })
})

describe('tendenciaPuntaje', () => {
  it('delta vs hace N días y racha en Compra', () => {
    let e = estadoVacio()
    const pts = [40, 50, 55, 63, 66, 70]
    pts.forEach((p, i) => {
      e = agregarSnapshot(e, `2026-01-0${i + 1}`, [fila('A', p)], precios({ A: 1 }))
    })
    const t = tendenciaPuntaje(e, 'A', 5)
    expect(t.actual).toBe(70)
    expect(t.previo).toBe(40)
    expect(t.delta).toBe(30)
    expect(t.diasEnCompra).toBe(3)
    expect(tendenciaPuntaje(e, 'ZZZ')).toBeNull()
  })
})
