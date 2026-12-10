import { useMemo } from 'react'
import { useJson } from './useJson'
import { useFilasCombinadas } from './useFilas'
import { armarSuperScreener } from './superScreener'

// Carga todas las fuentes (comparten el cache de useJson) y arma el puntaje
// consolidado por ticker. Devuelve además un Map ticker → fila.
// Sólo se monta en las vistas que lo muestran, así la home no baja de más.
export function useSuperScreener() {
  const { filas: listado, cargando: cL, error } = useFilasCombinadas()
  const s = useJson('screener.json')
  const w = useJson('warren_score.json')
  const r = useJson('rotacion.json')
  const g = useJson('senales.json')
  const c = useJson('scanner_setups.json')
  const f = useJson('figuras.json')

  const cargando = cL || s.cargando || w.cargando || r.cargando || g.cargando || c.cargando || f.cargando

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
    })
  }, [cargando, listado, s.data, w.data, r.data, g.data, c.data, f.data])

  const porTicker = useMemo(() => new Map(filas.map((x) => [x.ticker, x])), [filas])
  return { filas, porTicker, cargando, error }
}
