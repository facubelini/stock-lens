import { useMemo, useState } from 'react'
import { useSuperScreener, useSuperHistorial } from '../lib/useSuperScreener'
import { tendenciaPuntaje } from '../lib/superHistorial'
import { PanelMercado, PanelPesos, PanelBacktest, CeldaTendencia, PanelEvidencia, BarraVistas } from '../components/superscreener/Paneles'
import { useNotas } from '../lib/notas'
import { Link } from 'react-router-dom'
import { useClasificacion, aplicarClasificacion } from '../lib/clasificacion'
import { usePins } from '../lib/usePins'
import { exportarCSV } from '../lib/csv'
import { selectCls, inputCls } from '../lib/estilos'
import { FUENTES, CORTES_SUPER } from '../lib/superScreener'
import TickerLink from '../components/TickerLink'
import BotonPin from '../components/BotonPin'
import ComoSeCalcula, { Formula } from '../components/ComoSeCalcula'
import { TablaSkeleton, MensajeError, Vacio } from '../components/Estados'

const COLOR_ETIQUETA = {
  'Compra fuerte': { bg: 'rgba(34, 197, 94, 0.28)', color: '#7ee2a8' },
  Compra: { bg: 'rgba(34, 197, 94, 0.16)', color: '#7ee2a8' },
  Neutral: { bg: 'rgba(148, 163, 184, 0.14)', color: '#9aa7b5' },
  Evitar: { bg: 'rgba(239, 68, 68, 0.2)', color: '#ff9d9d' },
  'Sin datos': { bg: 'rgba(148, 163, 184, 0.08)', color: '#6b7684' },
}

function estiloVoto(v) {
  if (v == null) return { bg: 'transparent', color: '#4b5563', txt: '·' }
  if (v >= 0.75) return { bg: 'rgba(34, 197, 94, 0.32)', color: '#7ee2a8', txt: '▲▲' }
  if (v >= 0.5) return { bg: 'rgba(34, 197, 94, 0.18)', color: '#7ee2a8', txt: '▲' }
  if (v > 0) return { bg: 'rgba(56, 189, 248, 0.14)', color: '#7dd3fc', txt: '↗' }
  if (v === 0) return { bg: 'rgba(148, 163, 184, 0.1)', color: '#9aa7b5', txt: '—' }
  if (v > -0.75) return { bg: 'rgba(239, 68, 68, 0.16)', color: '#ff9d9d', txt: '▼' }
  return { bg: 'rgba(239, 68, 68, 0.3)', color: '#ff9d9d', txt: '▼▼' }
}

function Celda({ voto }) {
  const e = estiloVoto(voto?.voto)
  return (
    <td className="px-1 py-1 text-center" title={voto ? voto.detalle : 'Sin datos de esta fuente'}>
      <span
        className="inline-block min-w-[30px] rounded px-1.5 py-0.5 text-[11px] font-semibold"
        style={{ background: e.bg, color: e.color }}
      >
        {e.txt}
      </span>
    </td>
  )
}

function BarraPuntaje({ p }) {
  if (p == null) return <span className="text-terminal-dim">—</span>
  const color = p >= CORTES_SUPER.compra ? '#22c55e' : p >= CORTES_SUPER.neutral ? '#94a3b8' : '#ef4444'
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 text-right text-sm font-bold tabular" style={{ color }}>
        {p.toFixed(0)}
      </span>
      <div className="h-1.5 w-16 rounded bg-terminal-bg">
        <div className="h-1.5 rounded" style={{ width: `${p}%`, background: color }} />
      </div>
    </div>
  )
}

export default function SuperScreener() {
  const { filas: filasBase, cargando, error: eL, mercado } = useSuperScreener()
  const historial = useSuperHistorial()
  const { notas } = useNotas()
  const [comparar, setComparar] = useState([]) // hasta 4 tickers para /comparar
  const alternarComparar = (t) => setComparar((c) => (c.includes(t) ? c.filter((x) => x !== t) : c.length >= 4 ? c : [...c, t]))
  const { overrides } = useClasificacion()
  const { pins, isPinned, toggle } = usePins()

  const [busqueda, setBusqueda] = useState('')
  const [minAFavor, setMinAFavor] = useState(0)
  const [etiqueta, setEtiqueta] = useState('')
  const [soloFavoritos, setSoloFavoritos] = useState(false)
  const [limite, setLimite] = useState(100)

  const filas = useMemo(() => aplicarClasificacion(filasBase, overrides), [filasBase, overrides])

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return filas.filter((f) => {
      if (q && !f.ticker.toLowerCase().includes(q) && !(f.nombre ?? '').toLowerCase().includes(q)) return false
      if (f.aFavor < minAFavor) return false
      if (etiqueta && f.etiqueta !== etiqueta) return false
      if (soloFavoritos && !pins.has(f.ticker)) return false
      return true
    })
  }, [filas, busqueda, minAFavor, etiqueta, soloFavoritos, pins])

  const resumen = useMemo(() => {
    const c = { 'Compra fuerte': 0, Compra: 0, Neutral: 0, Evitar: 0 }
    for (const f of filas) if (c[f.etiqueta] != null) c[f.etiqueta]++
    return c
  }, [filas])

  const tendencias = useMemo(() => {
    const m = new Map()
    if (historial) for (const f of filasBase) m.set(f.ticker, tendenciaPuntaje(historial, f.ticker))
    return m
  }, [historial, filasBase])

  const colsCsv = [
    { key: 'ticker', label: 'Ticker' },
    { key: 'nombre', label: 'Empresa' },
    { key: 'puntaje', label: 'Puntaje' },
    { key: 'etiqueta', label: 'Veredicto' },
    { key: 'aFavor', label: 'Fuentes a favor' },
    { key: 'enContra', label: 'Fuentes en contra' },
    { key: 'opinan', label: 'Fuentes con datos' },
    { key: 'tendencia', label: 'Cambio vs 5 ruedas', valorCSV: (r) => tendencias.get(r.ticker)?.delta ?? '' },
    ...FUENTES.map((s) => ({ key: s.clave, label: s.label, valorCSV: (r) => r.votos[s.clave]?.detalle ?? '' })),
  ]

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-lg font-bold text-terminal-text">🧬 Super Screener Consolidado</h1>
        <p className="text-xs text-terminal-dim">
          Un solo puntaje (0-100) que resume lo que dicen todos los screeners del sitio sobre cada
          activo. Mientras más fuentes den compra a la vez, más alto.
        </p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Object.entries(resumen).map(([k, n]) => (
          <button
            key={k}
            type="button"
            onClick={() => setEtiqueta((e) => (e === k ? '' : k))}
            aria-pressed={etiqueta === k}
            className={`rounded-lg border px-3 py-2 text-left ${etiqueta === k ? 'border-terminal-accent' : 'border-terminal-border'} bg-terminal-panel`}
          >
            <div className="text-[11px] uppercase tracking-wide text-terminal-dim">{k}</div>
            <div className="text-xl font-bold tabular" style={{ color: COLOR_ETIQUETA[k].color }}>
              {n}
            </div>
          </button>
        ))}
      </div>

      <PanelMercado mercado={mercado} />

      <ComoSeCalcula titulo="¿Cómo se calcula el puntaje?">
        <p>
          Cada screener vota por separado un número entre -1 y +1 (▲▲ compra fuerte, ▲ compra, ↗ cerca,
          — neutral, ▼ en contra). Si una fuente no tiene datos del activo, no cuenta ni a favor ni en contra.
        </p>
        <p>
          <Formula>Puntaje = 50 + 50 × Σ(peso × voto) ÷ Σ(peso de las fuentes con datos)</Formula>
        </p>
        <ul className="list-disc pl-4">
          {FUENTES.map((s) => (
            <li key={s.clave}>
              <b className="text-terminal-text">{s.label}</b> — peso de fábrica {s.peso}{s.clave === 'senales' ? ' (solo opina si hay un gatillo hoy)' : ''}
            </li>
          ))}
        </ul>
        <p>
          Veredicto: <b>Compra fuerte</b> ≥ {CORTES_SUPER.fuerte} · <b>Compra</b> ≥ {CORTES_SUPER.compra} (los dos suben 4 u 8 puntos si el régimen de mercado es mixto o defensivo) ·{' '}
          <b>Neutral</b> ≥ {CORTES_SUPER.neutral} · <b>Evitar</b> por debajo. Hace falta que opinen al menos
          3 fuentes. "Fuentes a favor" cuenta cuántas dan ▲ o más. Pasá el mouse sobre cada celda para ver el
          dato real. Es orientativo: no es una recomendación de inversión.
        </p>
      </ComoSeCalcula>

      <PanelPesos />

      <BarraVistas
        filtros={{ busqueda, minAFavor, etiqueta, soloFavoritos }}
        aplicar={(f) => {
          setBusqueda(f.busqueda)
          setMinAFavor(f.minAFavor)
          setEtiqueta(f.etiqueta)
          setSoloFavoritos(f.soloFavoritos)
        }}
      />

      {comparar.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-terminal-accent/50 bg-terminal-accent/10 px-3 py-2 text-xs">
          <span className="text-terminal-text">Para comparar: <b>{comparar.join(', ')}</b> ({comparar.length}/4)</span>
          <Link to={`/comparar?t=${comparar.join(',')}`} className="rounded bg-terminal-accent px-2.5 py-1 font-semibold text-black hover:opacity-90">
            ⚖ Comparar
          </Link>
          <button type="button" onClick={() => setComparar([])} className="text-terminal-dim hover:text-terminal-text">
            ✕ limpiar
          </button>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar ticker o empresa…"
          aria-label="Buscar ticker o empresa"
          className={`${inputCls} w-full sm:w-52`}
        />
        <select className={selectCls} aria-label="Mínimo de fuentes a favor" value={minAFavor} onChange={(e) => setMinAFavor(Number(e.target.value))}>
          <option value={0}>Fuentes a favor: cualquiera</option>
          {[2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              Al menos {n} a favor
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-terminal-dim">
          <input type="checkbox" checked={soloFavoritos} onChange={(e) => setSoloFavoritos(e.target.checked)} />
          Solo ★ favoritos
        </label>
        <button
          type="button"
          onClick={() => exportarCSV('stock-lens-super-screener.csv', colsCsv, visibles)}
          className="ml-auto rounded border border-terminal-border px-2.5 py-1.5 text-sm text-terminal-dim hover:text-terminal-text"
        >
          ⬇ CSV
        </button>
        <span className="text-xs text-terminal-dim">
          {visibles.length} de {filas.length}
        </span>
      </div>

      {cargando ? (
        <TablaSkeleton columnas={8} />
      ) : eL ? (
        <MensajeError mensaje={eL} />
      ) : visibles.length === 0 ? (
        <Vacio />
      ) : (
        <>
          <div className="max-h-[75vh] overflow-auto rounded-lg border border-terminal-border">
            <table className="min-w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="bg-terminal-panel2 text-left text-[11px] uppercase tracking-wide text-terminal-dim">
                  <th className="w-6 px-1 py-2.5" />
                  <th className="w-6 px-1 py-2.5" title="Elegí hasta 4 para compararlos lado a lado">⚖</th>
                  <th className="px-2 py-2.5 font-semibold">Ticker</th>
                  <th className="px-2 py-2.5 font-semibold">Puntaje</th>
                  <th className="px-2 py-2.5 font-semibold">Veredicto</th>
                  <th className="px-2 py-2.5 text-center font-semibold" title="Fuentes que dan compra / fuentes con datos">
                    A favor
                  </th>
                  {historial && (
                    <th className="px-2 py-2.5 text-center font-semibold" title="Cambio del puntaje vs. hace 5 ruedas y días seguidos en Compra">
                      5 ruedas
                    </th>
                  )}
                  {FUENTES.map((s) => (
                    <th key={s.clave} className="px-1 py-2.5 text-center font-semibold" title={s.label}>
                      {s.label.split(' ')[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibles.slice(0, limite).map((f) => {
                  const e = COLOR_ETIQUETA[f.etiqueta]
                  return (
                    <tr key={f.ticker} className="border-t border-terminal-border hover:bg-terminal-panel2/40">
                      <td className="py-1 pl-2 pr-0 text-center">
                        <BotonPin ticker={f.ticker} isPinned={isPinned} toggle={toggle} />
                      </td>
                      <td className="px-1 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={comparar.includes(f.ticker)}
                          disabled={!comparar.includes(f.ticker) && comparar.length >= 4}
                          onChange={() => alternarComparar(f.ticker)}
                          aria-label={`Comparar ${f.ticker}`}
                        />
                      </td>
                      <td className="whitespace-nowrap px-2 py-1">
                        <TickerLink ticker={f.ticker} className="font-semibold" title={f.nombre} />
                        {notas[f.ticker] && (
                          <span className="ml-1 cursor-help" title={notas[f.ticker].texto}>
                            📝
                          </span>
                        )}
                        <div className="max-w-[170px] truncate text-[10px] text-terminal-dim">{f.nombre}</div>
                      </td>
                      <td className="px-2 py-1">
                        <BarraPuntaje p={f.opinan >= 3 ? f.puntaje : null} />
                      </td>
                      <td className="px-2 py-1">
                        <span className="whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-semibold" style={{ background: e.bg, color: e.color }}>
                          {f.etiqueta}
                        </span>
                      </td>
                      <td className="px-2 py-1 text-center tabular">
                        <b className="text-terminal-text">{f.aFavor}</b>
                        <span className="text-terminal-dim">/{f.opinan}</span>
                        {f.enContra > 0 && <span className="ml-1 text-[10px] text-terminal-down">−{f.enContra}</span>}
                      </td>
                      {historial && (
                        <td className="px-2 py-1 text-center">
                          <CeldaTendencia t={tendencias.get(f.ticker)} />
                        </td>
                      )}
                      {FUENTES.map((s) => (
                        <Celda key={s.clave} voto={f.votos[s.clave]} />
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {visibles.length > limite && (
            <button
              type="button"
              onClick={() => setLimite((l) => l + 100)}
              className="mt-3 w-full rounded border border-terminal-border py-2 text-sm text-terminal-dim hover:text-terminal-text"
            >
              Mostrar 100 más ({visibles.length - limite} restantes)
            </button>
          )}
        </>
      )}

      <PanelEvidencia />

      <PanelBacktest />
    </div>
  )
}
