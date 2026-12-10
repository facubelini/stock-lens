import { Link } from 'react-router-dom'
import { useSuperScreener } from '../../lib/useSuperScreener'
import { FUENTES } from '../../lib/superScreener'

const COLOR = { 'Compra fuerte': '#22c55e', Compra: '#4ade80', Neutral: '#94a3b8', Evitar: '#ef4444', 'Sin datos': '#6b7684' }

function colorVoto(v) {
  if (v == null) return '#4b5563'
  if (v >= 0.5) return '#22c55e'
  if (v > 0) return '#38bdf8'
  if (v === 0) return '#94a3b8'
  return '#ef4444'
}

// Resumen del Super Screener Consolidado para un ticker: el puntaje único va
// arriba y el detalle de cada screener queda debajo.
export default function SuperScreenerCard({ ticker }) {
  const { porTicker, cargando } = useSuperScreener()
  if (cargando) return null
  const s = porTicker.get(ticker)
  if (!s) return null
  const color = COLOR[s.etiqueta]
  return (
    <div className="mb-5 rounded-lg border border-terminal-border bg-terminal-panel p-3">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-terminal-text">🧬 Super Screener</h2>
        <span className="text-2xl font-bold tabular" style={{ color }}>
          {s.opinan >= 3 && s.puntaje != null ? Math.round(s.puntaje) : '—'}
          <span className="text-xs font-normal text-terminal-dim">/100</span>
        </span>
        <span className="rounded px-2 py-0.5 text-xs font-semibold" style={{ color, background: `${color}26` }}>
          {s.etiqueta}
        </span>
        <span className="text-xs text-terminal-dim">
          {s.aFavor} de {s.opinan} screeners a favor{s.enContra ? ` · ${s.enContra} en contra` : ''}
        </span>
        <Link to="/super-screener" className="ml-auto text-xs text-terminal-dim hover:text-terminal-accent hover:underline">
          Ver todos →
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
        {FUENTES.map((f) => {
          const v = s.votos[f.clave]
          return (
            <Link
              key={f.clave}
              to={f.ruta}
              className="rounded border border-terminal-border px-2 py-1 text-[11px] hover:border-terminal-accent/60"
              title={`Ir a ${f.label}`}
            >
              <div className="text-terminal-dim">{f.label}</div>
              <div className="font-semibold" style={{ color: colorVoto(v?.voto) }}>
                {v ? v.detalle : 'sin datos'}
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
