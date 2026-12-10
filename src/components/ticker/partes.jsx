import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { obtenerNoticias, clasificarSentimiento } from '../../lib/noticias'
import { nivelScore } from '../../lib/score'
import { TIMEFRAMES, ESTILO_VERDICT } from '../../lib/screenerEstilos'
import { fmtPct, fmtNum, fmtPrecio, fmtFechaCorta, hoyAR, estiloValor } from '../../lib/formato'
import { RATIOS as RATIOS_BASE, RATIOS_ANALISTAS } from '../../lib/ratios'
import { ExplicacionWarrenScore } from '../Explicaciones'
import ComoSeCalcula, { Formula } from '../ComoSeCalcula'
import { Anillo, Banderas, MiniBarra } from '../WarrenScoreVisual'

// Ratios fundamentales (definicion compartida) + los de analistas.
export const RATIOS = [...RATIOS_BASE, ...RATIOS_ANALISTAS]

export const DIST_MEDIAS = [
  { key: 'dist_ema21', label: 'EMA21' },
  { key: 'dist_ema50', label: 'EMA50' },
  { key: 'dist_ema150', label: 'EMA150' },
  { key: 'dist_sma200', label: 'SMA200' },
]

export const N_PEERS = 2

export function esETF(datos) {
  return /etf/i.test(datos?.sector ?? '') || /etf/i.test(datos?.industria ?? '')
}

// El proximo_earnings del pipeline a veces queda un dia o dos atras (Yahoo
// tarda en correr la fecha siguiente apenas paso el reporte) — solo tiene
// sentido mostrarlo si todavia no paso. "Hoy" en hora de Buenos Aires.
export function esFuturo(fechaISO) {
  if (!fechaISO) return false
  return fechaISO >= hoyAR()
}

// Solo links http(s): el link de la noticia viene de un feed externo
// (rss2json) y un "javascript:" o "data:" no puede terminar en un href.
export function urlSegura(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

// TradingView usa el exchange como prefijo: los .BA son BCBA:XXX y los .SA
// BMFBOVESPA:XXX (antes se armaba "YPFD-BA", que no existe).
export function urlTradingView(ticker) {
  const m = /^(.+)\.(BA|SA)$/.exec(ticker)
  if (m) {
    const exchange = m[2] === 'BA' ? 'BCBA' : 'BMFBOVESPA'
    return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(`${exchange}:${m[1]}`)}`
  }
  return `https://www.tradingview.com/symbols/${encodeURIComponent(ticker.replace('.', '-'))}/`
}

// OpenMarket (openmarket.xyz) abre el gráfico con ?symbol=TICKER. Sólo se arma
// el link para tickers de EE. UU./ADR: los .BA y .SA no tienen un símbolo
// confirmado en OpenMarket y mandarían a un gráfico equivocado.
export function urlOpenMarket(ticker) {
  if (/\.(BA|SA)$/.test(ticker)) return null
  return `https://openmarket.xyz/chart/?symbol=${encodeURIComponent(ticker.replace('.', '-'))}`
}

export const EXPLICACION_PARTE = {
  Tendencia: 'Precio vs. SMA200/EMA50 — más arriba de esas medias, más puntos.',
  Momentum: 'RSI — mejor cerca de 55 (ni sobrecomprado ni sobrevendido), penaliza los extremos.',
  Valuación: 'PER y PEG bajos suman — más barata, mejor.',
}

// Mismo calculo que ordena Listado (score.js) — ahi solo se ve un numero
// (o el desglose escondido en el tooltip del semaforo); aca se muestra
// entero, para responder "por que tiene este score" sin tener que ir a
// buscarlo a otra pestaña.
export function DesgloseScore({ resultado }) {
  if (!resultado) return null
  const nivel = nivelScore(resultado.score)
  return (
    <div className="mb-5 rounded-lg border border-terminal-border bg-terminal-panel p-4">
      <div className="mb-3 flex items-center gap-3">
        <h2 className="text-sm font-semibold text-terminal-text">Score</h2>
        <span className="text-2xl font-bold tabular" style={{ color: nivel.color }}>
          {resultado.score}
        </span>
        <span className="text-xs font-semibold" style={{ color: nivel.color }}>
          {nivel.txt}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {resultado.partes.map((p) => (
          <div key={p.k} className="rounded border border-terminal-border px-3 py-2.5">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-terminal-text">{p.k}</span>
              <span className="text-sm font-bold tabular text-terminal-text">{p.v}</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-terminal-border">
              <div className="h-full rounded-full bg-terminal-accent" style={{ width: `${p.v}%` }} />
            </div>
            <p className="mt-1.5 text-[10px] text-terminal-dim">
              {EXPLICACION_PARTE[p.k]} Peso {Math.round(p.w * 100)}%
              {Math.abs((p.wEfectivo ?? p.w) - p.w) > 0.001 && ` (efectivo ${Math.round(p.wEfectivo * 100)}%, falta otra parte)`}.
            </p>
            {p.calculo && (
              <p className="mt-1 rounded bg-terminal-bg px-1.5 py-1 font-mono text-[10px] leading-snug text-terminal-text">
                {p.calculo}
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-terminal-dim">
        <code>Score = Σ(parte × peso) / Σ(pesos disponibles)</code> ={' '}
        {resultado.partes.map((p) => `${p.v}×${Math.round(p.w * 100)}%`).join(' + ')} →{' '}
        <b className="text-terminal-text">{resultado.score}</b>. Cortes: ≥66 Favorable · ≥40 Neutral · &lt;40
        Flojo. Score orientativo 0-100 — no es recomendación de inversión. Si falta algún dato (ej.
        PEG), el peso de esa parte se reparte entre las que sí están disponibles.
      </p>
    </div>
  )
}

export function SeccionDividendos({ dividendos }) {
  if (!dividendos?.pagos?.length) return null
  const ultimos = [...dividendos.pagos].reverse().slice(0, 8)
  return (
    <div className="mb-5">
      <h2 className="mb-2 text-sm font-semibold text-terminal-text">Dividendos</h2>
      <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2 text-center">
          <div className="text-[10px] uppercase text-terminal-dim">Últimos 12 meses</div>
          <div className="tabular font-semibold text-terminal-text">
            ${fmtNum(dividendos.total_ultimos_12m, 2)} / acción
          </div>
        </div>
        <div className="rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2 text-center">
          <div className="text-[10px] uppercase text-terminal-dim">Crecimiento interanual</div>
          <div className="tabular font-semibold" style={estiloValor(dividendos.crecimiento_yoy, 15)}>
            {dividendos.crecimiento_yoy != null ? fmtPct(dividendos.crecimiento_yoy, { signo: true }) : 'N/D'}
          </div>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-terminal-border">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr className="bg-terminal-panel2 text-left text-xs uppercase tracking-wide text-terminal-dim">
              <th className="px-2 py-1.5 font-semibold">Fecha</th>
              <th className="px-2 py-1.5 text-right font-semibold">Monto / acción</th>
            </tr>
          </thead>
          <tbody>
            {ultimos.map((p) => (
              <tr key={p.fecha} className="border-t border-terminal-border">
                <td className="px-2 py-1 text-terminal-dim">{fmtFechaCorta(p.fecha)}</td>
                <td className="px-2 py-1 text-right tabular font-semibold text-terminal-text">${p.monto}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[11px] text-terminal-dim">
        Últimos ~5 años de pagos (yfinance). El crecimiento interanual compara la suma de los
        pagos del último año contra el año anterior (según la frecuencia real de pago).
      </p>
    </div>
  )
}

// Noticias via Google News RSS (rss2json como proxy CORS) — best effort: si
// falla o tarda, no bloquea el resto de la pagina ni muestra un error feo,
// simplemente no aparece la seccion.
export const ETIQUETA_SENTIMIENTO = {
  positivo: { icono: '🟢', texto: 'Positiva' },
  negativo: { icono: '🔴', texto: 'Negativa' },
  neutral: { icono: '⚪', texto: 'Neutra' },
}

export function NoticiasTicker({ ticker }) {
  const [estado, setEstado] = useState('cargando')
  const [items, setItems] = useState([])

  useEffect(() => {
    let activo = true
    setEstado('cargando')
    obtenerNoticias(`${ticker} stock`)
      .then((its) => {
        if (!activo) return
        setItems(its)
        setEstado('ok')
      })
      .catch(() => activo && setEstado('error'))
    return () => {
      activo = false
    }
  }, [ticker])

  const itemsConSentimiento = useMemo(
    () => items.map((n) => ({ ...n, _sentimiento: clasificarSentimiento(n.title) })),
    [items],
  )
  const conteo = useMemo(() => {
    const c = { positivo: 0, negativo: 0, neutral: 0 }
    for (const n of itemsConSentimiento) c[n._sentimiento]++
    return c
  }, [itemsConSentimiento])

  if (estado === 'error' || (estado === 'ok' && items.length === 0)) return null

  return (
    <div className="mb-5">
      <div className="mb-2 flex flex-wrap items-baseline gap-2">
        <h2 className="text-sm font-semibold text-terminal-text">Noticias recientes</h2>
        {estado === 'ok' && items.length > 0 && (
          <span className="text-xs text-terminal-dim">
            {ETIQUETA_SENTIMIENTO.positivo.icono} {conteo.positivo} · {ETIQUETA_SENTIMIENTO.negativo.icono}{' '}
            {conteo.negativo} · {ETIQUETA_SENTIMIENTO.neutral.icono} {conteo.neutral}
          </span>
        )}
      </div>
      {estado === 'cargando' ? (
        <div className="skeleton h-20 rounded-lg" />
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-terminal-border bg-terminal-panel p-3">
          {itemsConSentimiento.map((n, i) => {
            const s = ETIQUETA_SENTIMIENTO[n._sentimiento]
            const href = urlSegura(n.link)
            if (!href) return null
            return (
              <a
                key={i}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-terminal-text hover:text-terminal-accent hover:underline"
                title={`Sentimiento: ${s.texto} (heurística de palabras clave, no reemplaza leer la noticia)`}
              >
                <span className="mr-1">{s.icono}</span>
                {n.title}
                {n.pubDate && (
                  <span className="ml-1.5 text-[11px] font-normal text-terminal-dim">
                    {new Date(n.pubDate).toLocaleDateString('es-AR')}
                  </span>
                )}
              </a>
            )
          })}
        </div>
      )}
      <p className="mt-1.5 text-[11px] text-terminal-dim">
        Vía Google News. El sentimiento (🟢/🔴/⚪) es una heurística simple de palabras clave en el
        título en inglés, no análisis de lenguaje real — sirve como guía rápida, no reemplaza leer
        la noticia.
      </p>
    </div>
  )
}

export function CardVerdict({ tf, dato }) {
  const est = dato ? (ESTILO_VERDICT[dato.verdict] ?? ESTILO_VERDICT.NEUTRAL) : null
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel p-3">
      <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-terminal-dim">
        {tf.label}
      </div>
      {!dato ? (
        <span className="text-sm text-terminal-dim">N/D</span>
      ) : (
        <>
          <span
            className="mb-1.5 inline-block rounded px-2 py-0.5 text-xs font-semibold"
            style={{ backgroundColor: est.bg, color: est.color }}
          >
            {est.label}
          </span>
          <p className="text-[11px] leading-relaxed text-terminal-dim">{dato.motivo}</p>
        </>
      )}
    </div>
  )
}

// Historial reciente de un timeframe: una franja de cuadraditos, uno por
// fecha con dato, coloreados según el veredicto de ese día.
export function FranjaHistorial({ tfKey, entradas }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[11px] text-terminal-dim">
        {TIMEFRAMES.find((t) => t.key === tfKey)?.label}
      </span>
      <div className="flex flex-wrap gap-0.5">
        {entradas.map(({ fecha, verdict }) => {
          const est = verdict ? (ESTILO_VERDICT[verdict] ?? ESTILO_VERDICT.NEUTRAL) : null
          return (
            <span
              key={fecha}
              title={`${fecha}: ${verdict ?? 'N/D'}`}
              className="inline-block h-3 w-3 rounded-sm"
              style={{ backgroundColor: est?.color ?? 'rgba(148,163,184,0.15)' }}
            />
          )
        })}
      </div>
    </div>
  )
}

// Posición del precio dentro del rango de 52 semanas: barra rojo -> ámbar ->
// verde con un marcador en (precio − mín) / (máx − mín).
export function Rango52Semanas({ precio, min, max }) {
  if (precio == null || min == null || max == null || max <= min) return null
  const pos = Math.min(100, Math.max(0, ((precio - min) / (max - min)) * 100))
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2.5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold text-terminal-text">Posición en el rango de 52 semanas</h2>
        <span className="tabular text-sm font-bold" style={{ color: pos >= 66 ? '#22c55e' : pos >= 33 ? '#f5a524' : '#ef4444' }}>
          {fmtNum(pos, 0)}%
        </span>
      </div>
      <div
        className="relative h-2 rounded-full"
        style={{ background: 'linear-gradient(to right, #ef4444, #f5a524 50%, #22c55e)' }}
        role="img"
        aria-label={`Precio en el ${fmtNum(pos, 0)}% del rango de 52 semanas`}
      >
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-terminal-bg bg-terminal-text shadow"
          style={{ left: `${pos}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[11px] tabular text-terminal-dim">
        <span>mín {fmtPrecio(min)}</span>
        <span className="text-terminal-text">{fmtPrecio(precio)}</span>
        <span>máx {fmtPrecio(max)}</span>
      </div>
      <ComoSeCalcula className="mt-2">
        <p>
          <Formula>posición = (precio − mín 52s) / (máx 52s − mín 52s) × 100</Formula>, con mínimo y máximo
          de los cierres de las últimas 252 ruedas. 0% = en el mínimo del año, 100% = en el máximo.
        </p>
      </ComoSeCalcula>
    </div>
  )
}

// Precio "justo" del CEDEAR según el CCL implícito mediano de todos los
// CEDEARs del universo (meta.json) y el ratio de conversión.
export function PrecioCedear({ fila, ccl, cclData912 }) {
  if (fila?.cedear_ratio == null || fila.precio == null || !ccl) return null
  const recomendado = (fila.precio * ccl) / fila.cedear_ratio
  const dif = fila.cedear_precio != null ? (fila.cedear_precio / recomendado - 1) * 100 : null
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2.5">
      <h2 className="text-xs font-semibold text-terminal-text">🇦🇷 Precio recomendado del CEDEAR</h2>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="tabular text-xl font-bold text-terminal-accent">${fmtPrecio(recomendado)}</span>
        {fila.cedear_precio != null && (
          <span className="tabular text-xs text-terminal-dim">
            real ${fmtPrecio(fila.cedear_precio)}{' '}
            <span style={{ color: Math.abs(dif) <= 2 ? undefined : dif > 0 ? '#ef4444' : '#22c55e' }}>
              ({fmtPct(dif, { signo: true })})
            </span>
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] text-terminal-dim">
        Según CCL ${fmtNum(ccl, 2)} y ratio {fila.cedear_ratio}:1 — comparalo con el precio real en tu broker.
      </p>
      <ComoSeCalcula className="mt-2">
        <p>
          <Formula>precio CEDEAR = precio en USD × CCL ÷ ratio</Formula> = {fmtPrecio(fila.precio)} × {fmtNum(ccl, 2)} ÷{' '}
          {fila.cedear_ratio}. CCL = mediana del CCL implícito <Formula>precio CEDEAR × ratio / precio USD</Formula> de
          todos los CEDEARs del universo en la última corrida (descartando los que se alejan más de 15%). Ratio N:1 =
          N CEDEARs equivalen a 1 acción (Banco Comafi + carga manual).
          {cclData912 != null && (
            <>
              {' '}
              Cruce con data912.com (su propio CCL mediano del panel CEDEAR): ${fmtNum(cclData912, 2)} — se usa solo
              como comparación, el valor que se aplica arriba sigue siendo la mediana implícita propia.
            </>
          )}
        </p>
        {dif != null && (
          <p>
            Diferencia <Formula>real / recomendado − 1</Formula>: positiva = el CEDEAR cotiza más caro que lo que
            implica el CCL promedio (en rojo si pasa de ±2%), negativa = más barato. El precio real sale de data912.com
            (en vivo) y, si ese ticker no está ahí, del último cierre de BYMA vía Yahoo — el precio real puede tener
            demora en cualquiera de las dos fuentes.
          </p>
        )}
      </ComoSeCalcula>
    </div>
  )
}

export const PILARES_FICHA = [
  { key: 'tendencia', nombre: 'Tendencia', max: 25 },
  { key: 'fuerza', nombre: 'Fuerza RS', max: 30 },
  { key: 'contraccion', nombre: 'Contracción', max: 30 },
  { key: 'gatillo', nombre: 'Setup/Gatillo', max: 15 },
]

export function TarjetaWarren({ ws }) {
  if (!ws) return null
  const conScore = ws.total_score != null
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-terminal-text">
          🏆 Warren Score
          {ws.rank != null && (
            <span className="ml-2 font-normal text-terminal-dim">
              #{ws.rank} de {ws.total}
            </span>
          )}
        </h2>
        <Link to="/warren-score" className="text-xs text-terminal-dim hover:text-terminal-accent">
          Ver ranking →
        </Link>
      </div>
      {conScore ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex shrink-0 items-center gap-3">
            <Anillo score={ws.total_score} tam={72} />
            <div className="text-[11px] text-terminal-dim">
              {ws.stage && (
                <div title={ws.stage.tip}>
                  Stage {ws.stage.n}: <span className="text-terminal-text">{ws.stage.label}</span>
                </div>
              )}
              <div>
                RS <span className="text-terminal-text">{fmtNum(ws.rs_score ?? ws.pilares?.fuerza?.rs, 0)}</span>
                {ws.penalizacion?.pts < 0 && <> · penal. <span className="text-terminal-down">{fmtNum(ws.penalizacion.pts, 0)}</span></>}
              </div>
              {ws.penalizacion?.flags?.length > 0 && (
                <div className="mt-0.5 text-sm">
                  <Banderas flags={ws.penalizacion.flags} />
                </div>
              )}
              {ws.caps?.length > 0 && <div className="text-terminal-warn">Con tope: {ws.caps.join(', ')}</div>}
            </div>
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2">
            {PILARES_FICHA.map((p) => {
              const pts = ws.pilares?.[p.key]?.pts
              return (
                <div key={p.key} className="min-w-0">
                  <div className="mb-0.5 text-[11px] text-terminal-dim">
                    {p.nombre} /{p.max}
                  </div>
                  <MiniBarra pts={pts} max={p.max} ancho="w-full" />
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <p className="text-xs text-terminal-dim">Sin Warren Score: {ws.motivo ?? 'datos insuficientes'}.</p>
      )}
      {conScore && (
        <p className="mt-2 text-[11px] text-terminal-dim">
          Puesto = 1 + cantidad de tickers con score estrictamente mayor, entre los {ws.total} que tienen score (empates
          comparten puesto).
        </p>
      )}
      <ExplicacionWarrenScore className="mt-2" />
    </div>
  )
}

// Paneles de Señales (y el podio del Warren Score) donde aparece el ticker hoy.
export function TambienDestaca({ items }) {
  if (!items.length) return null
  return (
    <div className="mb-5 rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2.5">
      <h2 className="mb-1.5 text-xs font-semibold text-terminal-text">También destaca en</h2>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it) => (
          <Link
            key={it.key}
            to={it.to}
            className="rounded-full border border-terminal-border px-2.5 py-1 text-xs text-terminal-text hover:border-terminal-accent hover:text-terminal-accent"
          >
            {it.texto}
            {it.detalle && <span className="ml-1 text-terminal-dim">· {it.detalle}</span>}
          </Link>
        ))}
      </div>
    </div>
  )
}

export const btnExterno =
  'rounded border border-terminal-border bg-terminal-panel px-2.5 py-1.5 text-xs text-terminal-dim hover:border-terminal-accent hover:text-terminal-text'

