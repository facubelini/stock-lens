import { useMemo } from 'react'
import { useJson } from './useJson'
import { useFilasCombinadas } from './useFilas'
import { armarSuperScreener, ajusteMercado } from './superScreener'
import { usePrefsSuper } from './pesosSuper'

// Carga todas las fuentes (comparten el cache de useJson) y arma el puntaje
// consolidado por ticker, con los pesos del usuario y el ajuste de mercado.
// Devuelve además un Map ticker → fila. Sólo se monta en las vistas que lo
// muestran, así la home no baja de más.
export function useSuperScreener() {
  const { filas: listado, cargando: cL, error } = useFilasCombinadas()
  const s = useJson('screener.json')
  const w = useJson('warren_score.json')
  const r = useJson('rotacion.json')
  const g = useJson('senales.json')
  const c = useJson('scanner_setups.json')
  const f = useJson('figuras.json')
  const m = useJson('mercado_macro.json')
  const { pesos, mercado: usarMercado, personalizado } = usePrefsSuper()

  const cargando = cL || s.cargando || w.cargando || r.cargando || g.cargando || c.cargando || f.cargando || m.cargando

  // Contexto de mercado (siempre se calcula para mostrarlo; solo se aplica a
  // los cortes si el usuario lo dejó activado).
  const mercado = useMemo(() => ajusteMercado(m.data?.regimen), [m.data])
  const ajuste = usarMercado ? mercado.ajuste : 0

  const filas = useMemo(() => {
    if (cargando) return []
    const arr = (d) => (Array.isArray(d) ? d : (d?.acciones ?? []))
    return armarSuperScreener({
      listadoRows: listado,
      screenerRows: arr(s.data),
      warrenRows: w.data?.tickers ?? [],
      rotacion: r.data ?? {},
      senales: g.data ?? {},
      scannerRows: arr(c.data),
      figuras: f.data?.figuras ?? [],
      pesos,
      ajuste,
    })
  }, [cargando, listado, s.data, w.data, r.data, g.data, c.data, f.data, pesos, ajuste])

  const porTicker = useMemo(() => new Map(filas.map((x) => [x.ticker, x])), [filas])
  return { filas, porTicker, cargando, error, mercado, ajuste, usarMercado, personalizado }
}

// Historial liviano del puntaje (public/data/super_historial.json). Es
// opcional: hasta que el pipeline junte días, el archivo puede no existir.
export function useSuperHistorial() {
  const { data } = useJson('super_historial.json')
  return data?.fechas?.length ? data : null
}
