import { useCallback } from 'react'
import { crearStoreLocal } from './storeLocal'

// Vistas guardadas del Super Screener: un nombre + los filtros de la tabla.
// [{ id, nombre, filtros: { busqueda, minAFavor, etiqueta, soloFavoritos } }]
export const MAX_VISTAS = 20
export const FILTROS_VACIOS = { busqueda: '', minAFavor: 0, etiqueta: '', soloFavoritos: false }

export function normalizarVistas(v) {
  if (!Array.isArray(v)) return []
  const vistos = new Set()
  const out = []
  for (const x of v) {
    const nombre = String(x?.nombre ?? '').trim().slice(0, 40)
    if (!nombre || vistos.has(nombre)) continue
    vistos.add(nombre)
    const f = x?.filtros ?? {}
    out.push({
      id: nombre,
      nombre,
      filtros: {
        busqueda: String(f.busqueda ?? '').slice(0, 60),
        minAFavor: Math.min(6, Math.max(0, Number(f.minAFavor) || 0)),
        etiqueta: ['Compra fuerte', 'Compra', 'Neutral', 'Evitar'].includes(f.etiqueta) ? f.etiqueta : '',
        soloFavoritos: Boolean(f.soloFavoritos),
      },
    })
    if (out.length >= MAX_VISTAS) break
  }
  return out
}

const store = crearStoreLocal('stocklens_super_vistas', normalizarVistas)

export function useVistasSuper() {
  const vistas = store.useEstado()
  // Guardar con un nombre existente la pisa.
  const guardar = useCallback((nombre, filtros) => {
    const n = String(nombre).trim()
    if (!n) return
    const resto = store.get().filter((v) => v.nombre !== n.slice(0, 40))
    store.set([...resto, { nombre: n, filtros }])
  }, [])
  const borrar = useCallback((nombre) => store.set(store.get().filter((v) => v.nombre !== nombre)), [])
  const reemplazarTodas = useCallback((lista) => store.set([...normalizarVistas(lista), ...store.get()]), [])
  return { vistas, guardar, borrar, reemplazarTodas }
}
