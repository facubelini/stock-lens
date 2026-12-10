import { useSyncExternalStore } from 'react'

// Mini store sobre localStorage, compartido entre componentes (todos ven el
// mismo valor y se actualizan juntos). `normalizar` recibe lo leído (o null) y
// devuelve un estado válido: así un valor viejo o editado a mano no rompe nada.
export function crearStoreLocal(key, normalizar) {
  const leer = () => {
    try {
      return normalizar(JSON.parse(localStorage.getItem(key)))
    } catch {
      return normalizar(null)
    }
  }
  let estado = leer()
  const oyentes = new Set()
  const suscribir = (fn) => {
    oyentes.add(fn)
    return () => oyentes.delete(fn)
  }
  const get = () => estado
  const set = (nuevo) => {
    estado = normalizar(nuevo)
    try {
      localStorage.setItem(key, JSON.stringify(estado))
    } catch {
      /* almacenamiento no disponible: el cambio vale solo para esta sesión */
    }
    oyentes.forEach((fn) => fn())
  }
  return { get, set, useEstado: () => useSyncExternalStore(suscribir, get, get) }
}
