import { describe, it, expect } from 'vitest'
import { normalizarNotas } from '../../src/lib/notas'
import { normalizarVistas, MAX_VISTAS } from '../../src/lib/vistasSuper'
import { parsearConfig } from '../../src/lib/configBackup'
import { votoSenales } from '../../src/lib/superScreener'

describe('notas', () => {
  it('normaliza: mayúsculas, descarta vacías y basura', () => {
    expect(normalizarNotas({ aapl: { texto: 'comprar < 180', ts: 5 }, MSFT: { texto: '   ' }, X: null })).toEqual({ AAPL: { texto: 'comprar < 180', ts: 5 } })
    expect(normalizarNotas(null)).toEqual({})
    expect(normalizarNotas([1, 2])).toEqual({})
  })
})

describe('vistas guardadas', () => {
  it('sanea filtros, deduplica por nombre y respeta el tope', () => {
    const v = normalizarVistas([
      { nombre: ' Mis compras ', filtros: { minAFavor: 99, etiqueta: 'Otra', soloFavoritos: 1 } },
      { nombre: 'Mis compras', filtros: {} },
      { nombre: '', filtros: {} },
    ])
    expect(v).toHaveLength(1)
    expect(v[0].filtros).toEqual({ busqueda: '', minAFavor: 6, etiqueta: '', soloFavoritos: true })
    const muchas = normalizarVistas(Array.from({ length: 40 }, (_, i) => ({ nombre: `v${i}`, filtros: {} })))
    expect(muchas).toHaveLength(MAX_VISTAS)
    expect(normalizarVistas('x')).toEqual([])
  })
})

describe('backup de configuración', () => {
  it('trae notas y vistas, y un backup viejo sin ellas sigue funcionando', () => {
    const nuevo = parsearConfig(JSON.stringify({ version: 1, notas: { AAPL: { texto: 'x' } }, vistas: [{ nombre: 'a' }] }))
    expect(nuevo.notas).toEqual({ AAPL: { texto: 'x' } })
    expect(nuevo.vistas).toHaveLength(1)
    const viejo = parsearConfig(JSON.stringify({ version: 1, watchlist: [{ ticker: 'aapl' }] }))
    expect(viejo.notas).toEqual({})
    expect(viejo.vistas).toEqual([])
    expect(viejo.watchlist[0].ticker).toBe('AAPL')
  })
})

describe('fuente Señales', () => {
  const ctx = { vcpPorTicker: new Map(), senales: { ema200: {}, rsi_semanal: {} } }
  it('sin gatillo no opina (null), con gatillo vota a favor', () => {
    expect(votoSenales('AAA', ctx)).toBeNull()
    const conVcp = { ...ctx, vcpPorTicker: new Map([['AAA', { ticker: 'AAA', estado: 'Armado' }]]) }
    expect(votoSenales('AAA', conVcp).voto).toBeGreaterThan(0)
  })
})
