import { useCallback, useSyncExternalStore } from 'react'
import { FUENTES } from './superScreener'

// Preferencias del Super Screener guardadas en el navegador, compartidas entre
// la pestaña, la ficha del ticker y la Lista general (todas ven lo mismo):
//   pesos: { clave: peso } solo de las fuentes que el usuario movió
//   mercado: si el veredicto endurece sus cortes según el régimen de mercado
const KEY = 'stocklens_super_prefs'
const DEFAULT = { pesos: {}, mercado: true }

let estado = leer()
const oyentes = new Set()

function leer() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY))
    if (!v || typeof v !== 'object') return DEFAULT
    const pesos = {}
    for (const f of FUENTES) {
      const x = v.pesos?.[f.clave]
      if (Number.isFinite(x) && x >= 0 && x <= 5) pesos[f.clave] = x
    }
    return { pesos, mercado: v.mercado !== false }
  } catch {
    return DEFAULT
  }
}

function guardar(nuevo) {
  estado = nuevo
  try {
    localStorage.setItem(KEY, JSON.stringify(nuevo))
  } catch {
    /* almacenamiento no disponible: el cambio vale solo para esta sesión */
  }
  oyentes.forEach((fn) => fn())
}

const suscribir = (fn) => {
  oyentes.add(fn)
  return () => oyentes.delete(fn)
}
const instantanea = () => estado

export function usePrefsSuper() {
  const prefs = useSyncExternalStore(suscribir, instantanea, instantanea)
  const setPeso = useCallback((clave, valor) => {
    const pesos = { ...estado.pesos }
    const def = FUENTES.find((f) => f.clave === clave)?.peso
    if (valor === def) delete pesos[clave]
    else pesos[clave] = valor
    guardar({ ...estado, pesos })
  }, [])
  const resetPesos = useCallback(() => guardar({ ...estado, pesos: {} }), [])
  const setMercado = useCallback((v) => guardar({ ...estado, mercado: Boolean(v) }), [])
  return { pesos: prefs.pesos, mercado: prefs.mercado, personalizado: Object.keys(prefs.pesos).length > 0, setPeso, resetPesos, setMercado }
}
