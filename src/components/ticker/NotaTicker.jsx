import { useEffect, useState } from 'react'
import { useNotas, MAX_NOTA } from '../../lib/notas'

// Nota personal sobre el ticker. Se guarda sola al salir del cuadro (y al
// dejar de tipear un segundo); vive solo en este navegador.
export default function NotaTicker({ ticker }) {
  const { notas, setNota } = useNotas()
  const guardada = notas[ticker]?.texto ?? ''
  const [texto, setTexto] = useState(guardada)

  // Si cambia de ticker (o se restaura un backup), se recarga el cuadro.
  useEffect(() => setTexto(guardada), [ticker, guardada])

  useEffect(() => {
    if (texto === guardada) return undefined
    const id = setTimeout(() => setNota(ticker, texto), 1000)
    return () => clearTimeout(id)
  }, [texto, guardada, ticker, setNota])

  const ts = notas[ticker]?.ts
  return (
    <div className="mb-5 rounded-lg border border-terminal-border bg-terminal-panel p-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-terminal-text">📝 Mi nota sobre {ticker}</h2>
        <span className="text-[11px] text-terminal-dim">
          {texto !== guardada ? 'guardando…' : ts ? `guardada ${new Date(ts).toLocaleString('es-AR')}` : 'solo en este navegador'}
        </span>
      </div>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value.slice(0, MAX_NOTA))}
        onBlur={() => texto !== guardada && setNota(ticker, texto)}
        rows={3}
        placeholder="Por qué lo mirás, a qué precio lo comprarías, qué esperar del próximo reporte…"
        aria-label={`Nota sobre ${ticker}`}
        className="w-full resize-y rounded border border-terminal-border bg-terminal-bg px-2 py-1.5 text-sm text-terminal-text placeholder:text-terminal-dim focus:border-terminal-accent focus:outline-none"
      />
    </div>
  )
}
