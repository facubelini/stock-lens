import { hoyAR } from './formato'

// Días (calendario) que faltan para una fecha 'AAAA-MM-DD' desde hoy en hora
// de Buenos Aires: 0 = hoy, 1 = mañana, negativo = ya pasó. null si no hay fecha.
export function diasHasta(fechaISO, hoy = hoyAR()) {
  if (!fechaISO) return null
  const f = String(fechaISO).slice(0, 10)
  const a = Date.UTC(...f.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))))
  const b = Date.UTC(...hoy.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))))
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.round((a - b) / 86_400_000)
}

export function textoDias(d) {
  if (d == null) return ''
  if (d === 0) return 'hoy'
  if (d === 1) return 'mañana'
  return `en ${d} días`
}

// Ventana en la que vale la pena el aviso "reporta pronto".
export const DIAS_AVISO_EARNINGS = 7
