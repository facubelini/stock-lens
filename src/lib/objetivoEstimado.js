// Precio objetivo estimado para los activos sin consenso de analistas
// (ETFs, CEDEARs y locales sin cobertura). Lo calcula el pipeline
// (scripts/targets_estimados.py -> price_targets.json) y acá se mezcla en las
// filas SOLO donde falta el consenso real: nunca lo pisa. La fila queda con
// `objetivo_estimado` para que la interfaz lo marque como estimación.
import { useMemo } from 'react'
import { useJson } from './useJson'

export function aplicarObjetivoEstimado(filas, items) {
  if (!items || !filas?.length) return filas
  return filas.map((f) => {
    if (f.target_mean_price != null) return f
    const it = items[f.ticker]
    if (!it) return f
    return { ...f, target_mean_price: it.target, upside_pct: it.upside_pct, objetivo_estimado: it }
  })
}

// Items de price_targets.json ({TICKER: {...}}). Si el archivo todavía no
// existe en este layout de datos, queda vacío sin mostrar error.
export function useObjetivosEstimados() {
  const { data } = useJson('price_targets.json')
  return useMemo(() => data?.items ?? null, [data])
}

export function explicarObjetivoEstimado(it) {
  if (!it) return ''
  if (it.fuente === 'subyacente') {
    return `Estimado: no tiene consenso propio. Se traslada el upside de ${it.base} (su subyacente o ADR en EEUU) al precio de este activo.`
  }
  return `Estimado: es un ETF sin consenso propio. Promedio, ponderado por peso, del upside de sus ${it.n_holdings} principales posiciones con consenso (${it.cobertura_pct}% del fondo).`
}
