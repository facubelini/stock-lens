import { useCallback } from 'react'
import { crearStoreLocal } from './storeLocal'

// Notas personales por ticker ("por qué lo miro", "comprar bajo X"), guardadas
// solo en este navegador. { TICKER: { texto, ts } }
export const MAX_NOTA = 2000

export function normalizarNotas(v) {
  const out = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [t, n] of Object.entries(v)) {
    const texto = String(n?.texto ?? '').slice(0, MAX_NOTA)
    if (t && texto.trim()) out[t.toUpperCase()] = { texto, ts: Number(n?.ts) || 0 }
  }
  return out
}

const store = crearStoreLocal('stocklens_notas', normalizarNotas)

export function useNotas() {
  const notas = store.useEstado()
  const setNota = useCallback((ticker, texto) => {
    const t = String(ticker).toUpperCase()
    const nuevo = { ...store.get() }
    if (!String(texto ?? '').trim()) delete nuevo[t]
    else nuevo[t] = { texto: String(texto).slice(0, MAX_NOTA), ts: Date.now() }
    store.set(nuevo)
  }, [])
  const reemplazarTodas = useCallback((obj) => store.set({ ...store.get(), ...normalizarNotas(obj) }), [])
  return { notas, setNota, reemplazarTodas }
}
