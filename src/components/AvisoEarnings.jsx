import { diasHasta, textoDias, DIAS_AVISO_EARNINGS } from '../lib/earnings'
import { fmtFechaCorta } from '../lib/formato'
import TickerLink from './TickerLink'

// Badge para la ficha de un ticker: "📅 Reporta mañana". No se muestra si el
// reporte no cae dentro de la ventana de aviso.
export function BadgeEarnings({ proximo }) {
  const d = diasHasta(proximo?.fecha)
  if (d == null || d < 0 || d > DIAS_AVISO_EARNINGS) return null
  return (
    <span
      className="mt-2 inline-flex items-center gap-1 rounded border border-terminal-warn/50 bg-terminal-warn/10 px-2 py-0.5 text-xs font-semibold text-terminal-warn"
      title="Antes de abrir una posición de corto plazo, revisá el reporte: puede mover el precio con un gap."
    >
      📅 Reporta {textoDias(d)} ({fmtFechaCorta(String(proximo.fecha).slice(0, 10))}
      {proximo.estimado ? ', fecha estimada' : ''})
    </span>
  )
}

// Aviso para Mi Cartera: de tus tickers, cuáles reportan en los próximos días.
export function AvisoEarningsCartera({ filas }) {
  const proximos = filas
    .map((f) => ({ f, d: diasHasta(f.proximo_earnings?.fecha) }))
    .filter((x) => x.d != null && x.d >= 0 && x.d <= DIAS_AVISO_EARNINGS)
    .sort((a, b) => a.d - b.d)
  if (!proximos.length) return null
  return (
    <div className="mb-4 rounded-lg border border-terminal-warn/40 bg-terminal-warn/10 px-3 py-2 text-xs">
      <div className="mb-1 font-semibold text-terminal-warn">
        📅 {proximos.length} de tus tickers reporta{proximos.length === 1 ? '' : 'n'} en los próximos {DIAS_AVISO_EARNINGS} días
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {proximos.map(({ f, d }) => (
          <span key={f.ticker} className="text-terminal-dim">
            <TickerLink ticker={f.ticker} className="font-semibold text-terminal-text" conLogo={false} /> · {textoDias(d)}
          </span>
        ))}
      </div>
    </div>
  )
}
