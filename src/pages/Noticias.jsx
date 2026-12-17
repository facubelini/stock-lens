import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTickersNoticias, cargarNoticiasTickers, MAX_TICKERS_NOTICIAS } from '../lib/noticiasSeguimiento'
import { ETIQUETA_SENTIMIENTO, urlSegura } from '../components/ticker/partes'
import { useWatchlist } from '../lib/watchlist'
import { useFilasCombinadas } from '../lib/useFilas'
import BuscadorTicker from '../components/BuscadorTicker'
import { inputCls } from '../lib/estilos'

// Noticias de los tickers que vos elegís: lista propia (se guarda en este
// navegador), todas mezcladas de más nueva a más vieja, con filtro por
// ticker y por sentimiento. Fuente: Google News vía rss2json; el sentimiento
// es una heurística de palabras clave sobre el título en inglés.
function hace(ts) {
  if (!ts) return ''
  const min = Math.max(0, Math.round((Date.now() - ts) / 60000))
  if (min < 60) return `hace ${min} min`
  if (min < 60 * 24) return `hace ${Math.round(min / 60)} h`
  return `hace ${Math.round(min / 1440)} d`
}

export default function Noticias() {
  const { tickers, agregar, quitar, reemplazarTodos } = useTickersNoticias()
  const { watchlist } = useWatchlist()
  const { filas } = useFilasCombinadas()
  const [estado, setEstado] = useState({ cargando: false, items: [], fallidos: [], ts: null })
  const [filtroTicker, setFiltroTicker] = useState(null)
  const [filtroSent, setFiltroSent] = useState('todos')
  const [libre, setLibre] = useState('')

  const clave = tickers.join('|')
  const cargar = useCallback(
    async (forzar = false) => {
      if (!tickers.length) {
        setEstado({ cargando: false, items: [], fallidos: [], ts: null })
        return
      }
      setEstado((e) => ({ ...e, cargando: true }))
      const r = await cargarNoticiasTickers(tickers, { forzar })
      setEstado({ cargando: false, items: r.items, fallidos: r.fallidos, ts: Date.now() })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clave],
  )
  useEffect(() => {
    cargar(false)
  }, [cargar])

  const visibles = useMemo(
    () =>
      estado.items.filter(
        (n) =>
          (!filtroTicker || n.tickers.includes(filtroTicker)) &&
          (filtroSent === 'todos' || n.sentimiento === filtroSent),
      ),
    [estado.items, filtroTicker, filtroSent],
  )
  const cuenta = useMemo(() => {
    const c = {}
    for (const n of estado.items) for (const t of n.tickers) c[t] = (c[t] ?? 0) + 1
    return c
  }, [estado.items])

  const sumarLibre = (e) => {
    e.preventDefault()
    if (libre.trim()) agregar(libre)
    setLibre('')
  }
  const lleno = tickers.length >= MAX_TICKERS_NOTICIAS

  return (
    <div>
      <h1 className="mb-1 text-lg font-bold text-terminal-text">📰 Noticias de mis tickers</h1>
      <p className="mb-4 text-xs text-terminal-dim">
        Elegí los tickers que querés seguir (hasta {MAX_TICKERS_NOTICIAS}) y acá ves sus noticias juntas, de la más
        nueva a la más vieja. La lista se guarda en este navegador. Fuente: Google News. El sentimiento (🟢/🔴/⚪) es
        una heurística de palabras clave sobre el título en inglés: una guía rápida, no reemplaza leer la noticia.
      </p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {!lleno && (
          <BuscadorTicker
            filas={filas}
            excluir={tickers}
            onAdd={agregar}
            placeholder="Agregar ticker…"
          />
        )}
        <form onSubmit={sumarLibre} className="flex items-center gap-1.5">
          <input
            value={libre}
            onChange={(e) => setLibre(e.target.value)}
            placeholder='Búsqueda libre (ej. "bitcoin ETF")'
            aria-label="Búsqueda libre de noticias"
            disabled={lleno}
            className={`${inputCls} w-56`}
          />
          <button
            type="submit"
            disabled={lleno || !libre.trim()}
            className="rounded border border-terminal-border bg-terminal-panel px-2.5 py-1.5 text-xs text-terminal-dim hover:border-terminal-accent hover:text-terminal-text disabled:opacity-40"
          >
            Agregar
          </button>
        </form>
        {watchlist?.length > 0 && (
          <button
            type="button"
            onClick={() => reemplazarTodos([...tickers, ...watchlist.map((w) => w.ticker)])}
            className="rounded border border-terminal-border bg-terminal-panel px-2.5 py-1.5 text-xs text-terminal-dim hover:border-terminal-accent hover:text-terminal-text"
            title="Suma los tickers de tu lista de seguimiento (hasta el máximo)"
          >
            + Sumar mi lista ({watchlist.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => cargar(true)}
          disabled={estado.cargando || !tickers.length}
          className="ml-auto rounded border border-terminal-border bg-terminal-panel px-2.5 py-1.5 text-xs text-terminal-dim hover:border-terminal-accent hover:text-terminal-text disabled:opacity-40"
        >
          {estado.cargando ? '⏳ Buscando…' : '🔄 Actualizar noticias'}
        </button>
      </div>

      {tickers.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Tickers seguidos">
          <button
            type="button"
            onClick={() => setFiltroTicker(null)}
            aria-pressed={!filtroTicker}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${!filtroTicker ? 'border-terminal-accent text-terminal-accent' : 'border-terminal-border text-terminal-dim'}`}
          >
            Todos ({estado.items.length})
          </button>
          {tickers.map((t) => (
            <span
              key={t}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${filtroTicker === t ? 'border-terminal-accent text-terminal-accent' : 'border-terminal-border text-terminal-text'}`}
            >
              <button type="button" onClick={() => setFiltroTicker(filtroTicker === t ? null : t)} aria-pressed={filtroTicker === t}>
                {t}
                {cuenta[t] != null && <span className="ml-1 text-terminal-dim">{cuenta[t]}</span>}
              </button>
              <button
                type="button"
                onClick={() => {
                  quitar(t)
                  if (filtroTicker === t) setFiltroTicker(null)
                }}
                aria-label={`Quitar ${t}`}
                className="text-terminal-dim hover:text-terminal-down"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      {tickers.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Filtrar por sentimiento">
          {[
            ['todos', 'Todas'],
            ['positivo', '🟢 Positivas'],
            ['negativo', '🔴 Negativas'],
            ['neutral', '⚪ Neutrales'],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFiltroSent(k)}
              aria-pressed={filtroSent === k}
              className={`rounded border px-2 py-0.5 ${filtroSent === k ? 'border-terminal-accent text-terminal-accent' : 'border-terminal-border text-terminal-dim'}`}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {!tickers.length ? (
        <div className="rounded-lg border border-dashed border-terminal-border p-8 text-center text-sm text-terminal-dim">
          Todavía no seguís ningún ticker. Agregá uno arriba (o sumá tu lista de seguimiento) para ver sus noticias.
        </div>
      ) : estado.cargando && !estado.items.length ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Cargando noticias">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-12 rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {estado.fallidos.length > 0 && (
            <p role="status" className="text-xs text-terminal-warn">
              No se pudieron traer las noticias de: {estado.fallidos.join(', ')}. El servicio gratuito limita las
              consultas; probá "Actualizar noticias" en un rato.
            </p>
          )}
          {visibles.length === 0 && !estado.cargando && (
            <p className="py-6 text-center text-sm text-terminal-dim">No hay noticias con estos filtros.</p>
          )}
          {visibles.map((n) => {
            const s = ETIQUETA_SENTIMIENTO[n.sentimiento]
            const href = urlSegura(n.link)
            if (!href) return null
            return (
              <article key={n.link} className="rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2">
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-terminal-text hover:text-terminal-accent hover:underline"
                  title={`Sentimiento: ${s.texto} (heurística de palabras clave)`}
                >
                  <span className="mr-1">{s.icono}</span>
                  {n.titulo}
                </a>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-terminal-dim">
                  {n.tickers.map((t) =>
                    /\s/.test(t) ? (
                      <span key={t} className="rounded bg-terminal-bg px-1.5 py-0.5">{t}</span>
                    ) : (
                      <Link key={t} to={`/ticker/${t}`} className="rounded bg-terminal-bg px-1.5 py-0.5 font-semibold text-terminal-text hover:text-terminal-accent">
                        {t}
                      </Link>
                    ),
                  )}
                  {n.ts && <span title={new Date(n.ts).toLocaleString('es-AR')}>{hace(n.ts)}</span>}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
