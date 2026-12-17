import { describe, it, expect } from 'vitest'
import { normalizarTickersNoticias, normalizarEntradaNoticias, consultaDe, fechaNoticia, MAX_TICKERS_NOTICIAS } from '../../src/lib/noticiasSeguimiento'
import { aplicarObjetivoEstimado, explicarObjetivoEstimado } from '../../src/lib/objetivoEstimado'
import { exportarConfig, parsearConfig } from '../../src/lib/configBackup'

describe('noticias de tickers elegidos', () => {
  it('normaliza: mayúsculas, sin duplicados, límite y basura', () => {
    expect(normalizarTickersNoticias(['aapl', ' AAPL ', 'nvda', '', null, 7])).toEqual(['AAPL', 'NVDA', '7'])
    expect(normalizarTickersNoticias('no es lista')).toEqual([])
    const muchos = Array.from({ length: 50 }, (_, i) => `T${i}`)
    expect(normalizarTickersNoticias(muchos)).toHaveLength(MAX_TICKERS_NOTICIAS)
  })
  it('una búsqueda libre (con espacios) se respeta y no se duplica por mayúsculas', () => {
    expect(normalizarEntradaNoticias('  bitcoin   ETF ')).toBe('bitcoin ETF')
    expect(normalizarTickersNoticias(['bitcoin ETF', 'BITCOIN etf'])).toEqual(['bitcoin ETF'])
  })
  it('la consulta de un ticker agrega "stock"; la libre va tal cual', () => {
    expect(consultaDe('AAPL')).toBe('AAPL stock')
    expect(consultaDe('bitcoin ETF')).toBe('bitcoin ETF')
  })
  it('pubDate de rss2json es UTC aunque no traiga zona', () => {
    expect(fechaNoticia('2026-12-17 10:00:00')).toBe(Date.UTC(2026, 11, 17, 10, 0, 0))
    expect(fechaNoticia('2026-12-17T10:00:00Z')).toBe(Date.UTC(2026, 11, 17, 10, 0, 0))
    expect(fechaNoticia('basura')).toBeNull()
    expect(fechaNoticia(undefined)).toBeNull()
  })
  it('el backup guarda y restaura la lista de noticias (y acepta backups viejos)', () => {
    expect(parsearConfig(JSON.stringify({ version: 1, noticias: ['AAPL', 3, 'bitcoin ETF'] })).noticias).toEqual(['AAPL', 'bitcoin ETF'])
    expect(parsearConfig(JSON.stringify({ version: 1 })).noticias).toEqual([])
    expect(typeof exportarConfig).toBe('function')
  })
})

describe('precio objetivo estimado', () => {
  const items = { SPY: { target: 120, upside_pct: 20, fuente: 'holdings', n_holdings: 10, cobertura_pct: 37.8 } }
  it('rellena solo donde falta el consenso real', () => {
    const filas = [
      { ticker: 'SPY', target_mean_price: null, upside_pct: null },
      { ticker: 'AAPL', target_mean_price: 300, upside_pct: 5 },
    ]
    const r = aplicarObjetivoEstimado(filas, { ...items, AAPL: { target: 1, upside_pct: 99, fuente: 'holdings' } })
    expect(r[0]).toMatchObject({ target_mean_price: 120, upside_pct: 20, objetivo_estimado: items.SPY })
    expect(r[1]).toEqual(filas[1]) // el consenso real no se pisa
  })
  it('sin archivo de estimados deja todo igual', () => {
    const filas = [{ ticker: 'SPY', target_mean_price: null }]
    expect(aplicarObjetivoEstimado(filas, null)).toBe(filas)
  })
  it('explica el origen del número', () => {
    expect(explicarObjetivoEstimado({ fuente: 'subyacente', base: 'BRK-B' })).toMatch(/BRK-B/)
    expect(explicarObjetivoEstimado(items.SPY)).toMatch(/37.8% del fondo/)
  })
})
