// Seguimiento de noticias de los tickers que elige el usuario (pestaña
// Noticias). La lista vive en localStorage; las noticias se piden a Google
// News vía rss2json (ver noticias.js) con un cache en memoria de 10 minutos
// y poca concurrencia, porque rss2json (plan gratis) limita las consultas.
import { crearStoreLocal } from './storeLocal'
import { obtenerNoticias, clasificarSentimiento } from './noticias'

export const MAX_TICKERS_NOTICIAS = 20
const KEY = 'stocklens_noticias_tickers'

// Un ticker ("AAPL") se normaliza a mayúsculas; una consulta libre con
// espacios ("bitcoin ETF") se respeta tal cual.
export function normalizarEntradaNoticias(x) {
  const t = String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
  return t.includes(' ') ? t : t.toUpperCase()
}

export function normalizarTickersNoticias(v) {
  if (!Array.isArray(v)) return []
  const vistos = new Set()
  const out = []
  for (const x of v) {
    const t = normalizarEntradaNoticias(x)
    const k = t.toUpperCase()
    if (!t || vistos.has(k)) continue
    vistos.add(k)
    out.push(t)
    if (out.length >= MAX_TICKERS_NOTICIAS) break
  }
  return out
}

const store = crearStoreLocal(KEY, normalizarTickersNoticias)

export function useTickersNoticias() {
  const tickers = store.useEstado()
  return {
    tickers,
    agregar: (t) => store.set([...store.get(), t]),
    quitar: (t) => store.set(store.get().filter((x) => x.toUpperCase() !== String(t).toUpperCase())),
    reemplazarTodos: (lista) => store.set(lista),
    vaciar: () => store.set([]),
  }
}

// Consulta de Google News: un ticker se busca como "<TICKER> stock".
export const consultaDe = (entrada) => (entrada.includes(' ') ? entrada : `${entrada} stock`)

// rss2json manda pubDate como "AAAA-MM-DD HH:MM:SS" en UTC, sin zona.
export function fechaNoticia(pubDate) {
  if (!pubDate) return null
  const iso = /Z|[+-]\d\d:?\d\d$/.test(pubDate) ? pubDate : `${pubDate.replace(' ', 'T')}Z`
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? null : t
}

const TTL_MS = 10 * 60 * 1000
const cache = new Map() // entrada -> { ts, items }

async function noticiasDe(entrada, forzar) {
  const k = entrada.toUpperCase()
  const c = cache.get(k)
  if (!forzar && c && Date.now() - c.ts < TTL_MS) return c.items
  const items = await obtenerNoticias(consultaDe(entrada))
  cache.set(k, { ts: Date.now(), items })
  return items
}

// Trae las noticias de varias entradas (de a 3 a la vez). Devuelve
// { items, fallidos }: items ordenados de la más nueva a la más vieja, cada
// uno con su ticker y su sentimiento; fallidos = entradas sin respuesta.
export async function cargarNoticiasTickers(entradas, { forzar = false } = {}) {
  const items = []
  const fallidos = []
  const cola = [...entradas]
  const trabajador = async () => {
    while (cola.length) {
      const e = cola.shift()
      try {
        for (const n of await noticiasDe(e, forzar)) {
          items.push({
            ticker: e,
            titulo: n.title,
            link: n.link,
            fuente: n.author || n.source || '',
            ts: fechaNoticia(n.pubDate),
            sentimiento: clasificarSentimiento(n.title),
          })
        }
      } catch {
        fallidos.push(e)
      }
    }
  }
  await Promise.all([trabajador(), trabajador(), trabajador()])
  // Misma noticia para dos tickers (ej. "NVDA" y "AMD"): una sola fila con ambos.
  const porLink = new Map()
  for (const it of items) {
    const prev = porLink.get(it.link)
    if (prev) {
      if (!prev.tickers.includes(it.ticker)) prev.tickers.push(it.ticker)
    } else porLink.set(it.link, { ...it, tickers: [it.ticker] })
  }
  const unicas = [...porLink.values()].sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0))
  return { items: unicas, fallidos }
}
