import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useSuperScreener } from '../lib/useSuperScreener'
import { useFilasCombinadas } from '../lib/useFilas'
import { FUENTES } from '../lib/superScreener'
import { calcularScore } from '../lib/score'
import { RATIOS, renderRatio } from '../lib/ratios'
import { fmtPct, fmtNum, fmtPrecio, fmtFechaCorta } from '../lib/formato'
import { diasHasta, textoDias } from '../lib/earnings'
import { useNotas } from '../lib/notas'
import TickerLink from '../components/TickerLink'
import BuscadorTicker from '../components/BuscadorTicker'
import { TablaSkeleton, MensajeError } from '../components/Estados'

const MAX = 4
const COLOR_ETIQUETA = { 'Compra fuerte': '#22c55e', Compra: '#4ade80', Neutral: '#94a3b8', Evitar: '#ef4444', 'Sin datos': '#6b7684' }

function colorVoto(v) {
  if (v == null) return '#6b7684'
  if (v >= 0.5) return '#22c55e'
  if (v > 0) return '#38bdf8'
  if (v === 0) return '#94a3b8'
  return '#ef4444'
}

const MEDIAS = [
  ['dist_ema21', 'vs EMA21'],
  ['dist_ema50', 'vs EMA50'],
  ['dist_ema150', 'vs EMA150'],
  ['dist_sma200', 'vs SMA200'],
]

function Seccion({ titulo, n }) {
  return (
    <tr className="bg-terminal-panel2">
      <td colSpan={n + 1} className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-terminal-accent">
        {titulo}
      </td>
    </tr>
  )
}

function Fila({ label, valores, mejor }) {
  return (
    <tr className="border-t border-terminal-border">
      <th scope="row" className="whitespace-nowrap px-3 py-1.5 text-left text-xs font-normal text-terminal-dim">
        {label}
      </th>
      {valores.map((v, i) => (
        <td
          key={i}
          className={`px-3 py-1.5 text-sm tabular ${mejor === i ? 'bg-terminal-up/10 font-semibold text-terminal-up' : 'text-terminal-text'}`}
          style={v?.color ? { color: v.color } : undefined}
        >
          {v && typeof v === 'object' && 'txt' in v ? v.txt : (v ?? '—')}
        </td>
      ))}
    </tr>
  )
}

// Índice del mayor valor numérico (o null si no hay al menos dos valores).
function maxIdx(nums) {
  const validos = nums.filter((x) => x != null)
  if (validos.length < 2) return null
  const m = Math.max(...validos)
  return nums.indexOf(m)
}

export default function Comparar() {
  const [params, setParams] = useSearchParams()
  const tickers = useMemo(
    () => [...new Set((params.get('t') ?? '').split(',').map((t) => t.trim().toUpperCase()).filter(Boolean))].slice(0, MAX),
    [params],
  )
  const { porTicker, cargando: cS, error } = useSuperScreener()
  const { filas: base, cargando: cB } = useFilasCombinadas()
  const { notas } = useNotas()

  const porTickerBase = useMemo(() => new Map(base.map((f) => [f.ticker, f])), [base])
  const setTickers = (lista) => setParams(lista.length ? { t: lista.join(',') } : {}, { replace: true })
  const agregar = (t) => tickers.length < MAX && !tickers.includes(t) && setTickers([...tickers, t])
  const quitar = (t) => setTickers(tickers.filter((x) => x !== t))

  const cols = tickers.map((t) => ({ t, s: porTicker.get(t), b: porTickerBase.get(t) }))
  const n = cols.length

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-lg font-bold text-terminal-text">⚖ Comparar tickers</h1>
        <p className="text-xs text-terminal-dim">
          Hasta {MAX} activos lado a lado: puntaje del Super Screener con el voto de cada fuente, precio y medias, y fundamentales.
          Se resalta en verde el mejor valor donde "más es mejor". También podés elegirlos con el ⚖ de la tabla del{' '}
          <Link to="/super-screener" className="underline hover:text-terminal-accent">Super Screener</Link>.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <BuscadorTicker filas={base} excluir={tickers} onAdd={agregar} placeholder={tickers.length >= MAX ? `Máximo ${MAX}` : 'Agregar ticker…'} />
        {tickers.map((t) => (
          <span key={t} className="flex items-center gap-1 rounded border border-terminal-border bg-terminal-panel px-2 py-1 text-xs">
            <b className="text-terminal-text">{t}</b>
            <button type="button" onClick={() => quitar(t)} aria-label={`Quitar ${t}`} className="text-terminal-dim hover:text-terminal-down">
              ✕
            </button>
          </span>
        ))}
        {tickers.length > 0 && (
          <button type="button" onClick={() => setTickers([])} className="text-xs text-terminal-dim hover:text-terminal-text">
            limpiar todo
          </button>
        )}
      </div>

      {error ? (
        <MensajeError mensaje={error} />
      ) : tickers.length === 0 ? (
        <div className="rounded-lg border border-terminal-border bg-terminal-panel p-8 text-center text-sm text-terminal-dim">
          Agregá al menos un ticker para empezar.
        </div>
      ) : cS || cB ? (
        <TablaSkeleton columnas={n + 1} filas={8} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-terminal-border">
          <table className="min-w-full border-collapse">
            <thead>
              <tr className="bg-terminal-panel2">
                <th className="px-3 py-2" />
                {cols.map(({ t, b }) => (
                  <th key={t} className="min-w-[170px] px-3 py-2 text-left align-top">
                    <TickerLink ticker={t} className="text-base font-bold" />
                    <div className="max-w-[200px] truncate text-[11px] font-normal text-terminal-dim">{b?.nombre ?? 'sin datos'}</div>
                    <div className="max-w-[200px] truncate text-[10px] font-normal text-terminal-dim">{b?.industria}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Seccion titulo="🧬 Super Screener" n={n} />
              <Fila
                label="Puntaje (0-100)"
                valores={cols.map(({ s }) => (s && s.opinan >= 3 && s.puntaje != null ? { txt: Math.round(s.puntaje), color: COLOR_ETIQUETA[s.etiqueta] } : '—'))}
                mejor={maxIdx(cols.map(({ s }) => (s && s.opinan >= 3 ? s.puntaje : null)))}
              />
              <Fila label="Veredicto" valores={cols.map(({ s }) => (s ? { txt: s.etiqueta, color: COLOR_ETIQUETA[s.etiqueta] } : '—'))} />
              <Fila
                label="Fuentes a favor"
                valores={cols.map(({ s }) => (s ? `${s.aFavor} de ${s.opinan}${s.enContra ? ` (−${s.enContra})` : ''}` : '—'))}
                mejor={maxIdx(cols.map(({ s }) => s?.aFavor ?? null))}
              />
              {FUENTES.map((f) => (
                <Fila
                  key={f.clave}
                  label={f.label}
                  valores={cols.map(({ s }) => {
                    const v = s?.votos?.[f.clave]
                    return v ? { txt: v.detalle, color: colorVoto(v.voto) } : { txt: 'sin datos', color: '#6b7684' }
                  })}
                />
              ))}

              <Seccion titulo="📈 Precio y técnico" n={n} />
              <Fila label="Precio" valores={cols.map(({ b }) => (b?.precio != null ? fmtPrecio(b.precio) : '—'))} />
              <Fila
                label="Variación hoy"
                valores={cols.map(({ b }) => (b?.var_pct != null ? { txt: fmtPct(b.var_pct, { signo: true }), color: b.var_pct >= 0 ? '#22c55e' : '#ef4444' } : '—'))}
              />
              <Fila label="RSI(14)" valores={cols.map(({ b }) => (b?.rsi != null ? fmtNum(b.rsi, 1) : '—'))} />
              <Fila
                label="Score del listado"
                valores={cols.map(({ b }) => {
                  const r = b ? calcularScore(b) : null
                  return r?.score != null ? Math.round(r.score) : '—'
                })}
                mejor={maxIdx(cols.map(({ b }) => (b ? (calcularScore(b)?.score ?? null) : null)))}
              />
              {MEDIAS.map(([k, label]) => (
                <Fila key={k} label={label} valores={cols.map(({ b }) => (b?.[k] != null ? fmtPct(b[k], { signo: true }) : '—'))} />
              ))}

              <Seccion titulo="🏦 Fundamentales" n={n} />
              {RATIOS.map((r) => (
                <Fila key={r.key} label={r.label} valores={cols.map(({ b }) => (b ? renderRatio(r, b) : '—'))} />
              ))}
              <Fila
                label="Próximo reporte"
                valores={cols.map(({ b }) => {
                  const f = b?.proximo_earnings?.fecha
                  const d = diasHasta(f)
                  return f && d != null && d >= 0 ? `${fmtFechaCorta(String(f).slice(0, 10))} (${textoDias(d)})` : '—'
                })}
              />

              <Seccion titulo="📝 Mis notas" n={n} />
              <Fila label="Nota" valores={cols.map(({ t }) => (notas[t] ? { txt: notas[t].texto } : '—'))} />
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
