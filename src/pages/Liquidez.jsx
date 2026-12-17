import { useMemo, useState } from 'react'
import { useJson } from '../lib/useJson'
import { fmtNum } from '../lib/formato'
import ComoSeCalcula, { Formula } from '../components/ComoSeCalcula'
import { MensajeError } from '../components/Estados'

// Nivel de liquidez global: puntaje 0-100 = 100·Φ(z̄ Liquidez − z̄ Estrés −
// Fondeo), calculado por scripts/liquidez_global.py con series de FRED. Acá
// solo se dibuja: termómetro por bandas, números grandes, historial y la
// tabla de componentes con su z-score (cada número muestra de dónde sale).
const COLOR = {
  sequia: '#d97c3a',
  ajuste: '#e0b84c',
  neutral: '#8a9a94',
  expansion: '#5fb8a6',
  inundacion: '#4a8fe0',
}
const FONDO_BANDA = {
  sequia: '#3a2517',
  ajuste: '#3a3014',
  neutral: '#1f2d2b',
  expansion: '#17332f',
  inundacion: '#16264a',
}
const ETIQUETA_BANDA = { sequia: '< 20', ajuste: '20-40', neutral: '40-60', expansion: '60-80', inundacion: '> 80' }
const f1 = (v) => fmtNum(v, 1)
// 'AAAA-MM-DD' -> 'DD/MM/AAAA' sin pasar por Date (evita el corrimiento de zona horaria).
const fmtFecha = (iso) => String(iso).split('-').reverse().join('/')
const signo = (v, d = 1) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}${fmtNum(Math.abs(v), d)}`)

function Kpi({ titulo, children, color }) {
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel px-3.5 py-2.5">
      <div className="text-[10px] uppercase tracking-wide text-terminal-dim">{titulo}</div>
      <div className="text-xl font-bold" style={color ? { color } : undefined}>
        {children}
      </div>
    </div>
  )
}

// Termómetro vertical: 5 bandas de fondo, relleno hasta el puntaje y una
// flecha en el nivel actual.
function Termometro({ bandas, score, clave }) {
  const H = 380
  const top = 24
  const x0 = 70
  const w = 78
  const y = (v) => top + H - (v / 100) * H
  const color = COLOR[clave]
  return (
    <svg viewBox="0 0 330 430" className="h-auto w-full max-w-[330px]" role="img" aria-label={`Termómetro de liquidez: ${f1(score)} de 100`}>
      <defs>
        <clipPath id="tubo">
          <rect x={x0} y={top} width={w} height={H} rx="16" />
        </clipPath>
      </defs>
      <g clipPath="url(#tubo)">
        {bandas.map((b) => (
          <rect key={b.clave} x={x0} y={y(b.hasta)} width={w} height={y(b.desde) - y(b.hasta)} fill={FONDO_BANDA[b.clave]} />
        ))}
        <rect x={x0} y={y(score)} width={w} height={top + H - y(score)} fill={color} opacity="0.92" />
        {bandas.slice(1).map((b) => (
          <line key={b.clave} x1={x0} x2={x0 + w} y1={y(b.desde)} y2={y(b.desde)} stroke="#0b1412" strokeDasharray="3 3" />
        ))}
      </g>
      <rect x={x0} y={top} width={w} height={H} rx="16" fill="none" stroke="#3b5148" strokeWidth="2.5" />
      {[0, 20, 40, 60, 80, 100].map((v) => (
        <g key={v}>
          <text x={x0 - 14} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#8aa097">
            {v}
          </text>
          <line x1={x0 - 10} x2={x0 - 2} y1={y(v)} y2={y(v)} stroke="#8aa097" />
        </g>
      ))}
      {bandas.map((b) => (
        <text
          key={b.clave}
          x={x0 + w + 40}
          y={y((b.desde + b.hasta) / 2) + 5}
          fontSize="15"
          fontWeight="700"
          fill={COLOR[b.clave]}
        >
          {b.etiqueta}
        </text>
      ))}
      <line x1={x0 - 8} x2={x0 + w + 26} y1={y(score)} y2={y(score)} stroke="#fff" strokeWidth="2.5" strokeDasharray="2 4" />
      <path d={`M${x0 + w + 22},${y(score) - 7} l12,7 l-12,7 z`} fill="#fff" />
    </svg>
  )
}

// Historial semanal con las mismas bandas de fondo.
function Historial({ datos, bandas }) {
  const [hover, setHover] = useState(null)
  const W = 720
  const H = 220
  const m = { l: 34, r: 12, t: 10, b: 22 }
  const iw = W - m.l - m.r
  const ih = H - m.t - m.b
  const n = datos.length
  const x = (i) => m.l + (n <= 1 ? 0 : (i / (n - 1)) * iw)
  const y = (v) => m.t + ih - (v / 100) * ih
  const linea = datos.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.p).toFixed(1)}`).join(' ')
  const ticksX = [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1].filter((v, i, a) => a.indexOf(v) === i)
  const cual = hover ?? n - 1
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel p-3.5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-terminal-text">Evolución del puntaje (semanal, 3 años)</h2>
        <span className="text-xs text-terminal-dim">
          {fmtFecha(datos[cual].f)}: <b className="text-terminal-text">{f1(datos[cual].p)}</b>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label="Evolución semanal del puntaje de liquidez"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - r.left) / r.width) * W
          setHover(Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / iw) * (n - 1)))))
        }}
      >
        {bandas.map((b) => (
          <rect key={b.clave} x={m.l} y={y(b.hasta)} width={iw} height={y(b.desde) - y(b.hasta)} fill={FONDO_BANDA[b.clave]} opacity="0.75" />
        ))}
        {[0, 20, 40, 60, 80, 100].map((v) => (
          <text key={v} x={m.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#8aa097">
            {v}
          </text>
        ))}
        {ticksX.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="10" fill="#8aa097">
            {fmtFecha(datos[i].f)}
          </text>
        ))}
        <path d={linea} fill="none" stroke="#e8efe9" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx={x(cual)} cy={y(datos[cual].p)} r="4" fill="#fff" stroke="#0b1412" />
      </svg>
    </div>
  )
}

function ZBarra({ z, malo = false }) {
  if (z == null) return <span className="text-terminal-dim">—</span>
  const pct = Math.min(Math.abs(z), 3) / 3 * 50
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 w-28 rounded bg-terminal-bg">
        <div className="absolute left-1/2 top-0 h-2 w-px bg-terminal-border" />
        <div
          className={`absolute top-0 h-2 rounded ${(z >= 0) !== malo ? 'bg-terminal-accent' : 'bg-terminal-down'}`}
          style={z >= 0 ? { left: '50%', width: `${pct}%` } : { right: '50%', width: `${pct}%` }}
        />
      </div>
      <span className="w-12 text-right tabular-nums">{signo(z, 2)}</span>
    </div>
  )
}

const NOMBRE_LIQ = {
  liq_neta: 'Liquidez neta de la Fed',
  impulso: 'Impulso (13 semanas)',
  dolar: 'Dólar amplio (invertido)',
  g3: 'Balances Fed + BCE + BoJ (13 sem.)',
}
const fmtValor = (v, unidad) => {
  if (v == null) return '—'
  if (unidad === 'USD mil M') return `${fmtNum(v, 0)} mil M`
  return fmtNum(v, 1)
}

function TablaComponentes({ titulo, nota, filas, signoTxt, malo = false }) {
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel p-3.5">
      <h3 className="text-sm font-semibold text-terminal-text">{titulo}</h3>
      <p className="mb-2 text-[11px] text-terminal-dim">{nota}</p>
      <table className="w-full text-xs">
        <tbody>
          {filas.map((f) => (
            <tr key={f.clave} className="border-t border-terminal-border">
              <td className="py-1.5 pr-2 align-top">
                <div className="font-medium text-terminal-text">{f.nombre}</div>
                <div className="text-[11px] text-terminal-dim">{f.descripcion}</div>
              </td>
              <td className="py-1.5 pr-3 text-right align-top tabular-nums text-terminal-text">{f.valorTxt}</td>
              <td className="py-1.5 align-top">
                {f.z !== undefined ? <ZBarra z={f.z} malo={malo} /> : <span className="tabular-nums text-terminal-down">{f.penalidadTxt}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {signoTxt && <p className="mt-2 text-[11px] text-terminal-dim">{signoTxt}</p>}
    </div>
  )
}

export default function Liquidez() {
  const { data, cargando, error } = useJson('liquidez_global.json')

  const filas = useMemo(() => {
    if (!data) return null
    return {
      liquidez: data.componentes.liquidez.map((c) => ({
        ...c, nombre: NOMBRE_LIQ[c.clave] ?? c.clave, valorTxt: fmtValor(c.valor, c.unidad),
      })),
      estres: data.componentes.estres.map((c) => ({ ...c, valorTxt: fmtNum(c.valor, 2) })),
      fondeo: data.componentes.fondeo.map((c) => ({
        ...c,
        nombre: c.clave === 'spread' ? 'Spread SOFR − IORB' : 'Colchón de reservas',
        valorTxt: c.clave === 'spread' ? `${signo(c.valor * 100, 1)} pb` : `${fmtNum(c.valor, 0)} mil M`,
        z: undefined,
        penalidadTxt: c.penalidad > 0 ? `−${fmtNum(c.penalidad, 2)} z` : 'sin penalidad',
      })),
    }
  }, [data])

  if (error) return <MensajeError mensaje={`No se pudo cargar la liquidez global: ${error}`} />
  if (cargando || !data) return <div className="skeleton h-64 w-full" role="status" aria-label="Cargando liquidez global" />

  const { score, regimen, bandas } = data
  const color = COLOR[regimen.clave]
  const siguiente = bandas.find((b) => b.desde > score)
  const esMasBaja = regimen.clave === 'sequia'

  return (
    <div>
      <h1 className="text-3xl font-extrabold tracking-tight text-terminal-text">Nivel de liquidez global</h1>
      <p className="mb-4 mt-1 text-xs text-terminal-dim">
        Puntaje = 100 × Φ(z̄ Liquidez − z̄ Estrés − Fondeo) · escala 0-100 · z-scores a 3 años · Fondeo solo penaliza
        (SOFR-IORB sobre 0 y falta de colchón de reservas). Datos al {fmtFecha(data.fecha_dato)} (FRED).
      </p>

      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Kpi titulo="Puntaje" color={color}>{f1(score)}</Kpi>
        <Kpi titulo="Régimen" color={color}>{regimen.etiqueta}</Kpi>
        <Kpi titulo={siguiente ? 'Al próximo régimen' : 'Al próximo régimen'}>
          {data.al_proximo == null ? 'Máximo' : signo(data.al_proximo)}
        </Kpi>
        <Kpi titulo="A Neutral">{data.a_neutral === 0 ? 'En Neutral' : signo(data.a_neutral)}</Kpi>
      </div>

      <div className="mb-4 grid gap-6 rounded-xl border border-terminal-border bg-terminal-panel p-5 md:grid-cols-[330px_1fr]">
        <div className="flex justify-center">
          <Termometro bandas={bandas} score={score} clave={regimen.clave} />
        </div>
        <div className="flex flex-col justify-center">
          <div className="text-[96px] font-black leading-none tracking-tight sm:text-[128px]" style={{ color }}>
            {f1(score)}
          </div>
          <div className="mt-3 text-xl font-extrabold uppercase tracking-wide" style={{ color }}>
            {regimen.etiqueta} de liquidez
          </div>
          <div className="mt-1 text-sm text-terminal-dim">
            {esMasBaja ? 'Banda más baja · ' : ''}
            {data.al_proximo == null
              ? 'Banda más alta'
              : `${f1(data.al_proximo)} pts ${esMasBaja ? 'bajo ajuste' : `para ${siguiente?.etiqueta ?? 'el próximo régimen'}`}`}
          </div>
          <div className="mt-0.5 text-sm font-semibold text-terminal-text">
            Sin fondeo {f1(data.sin_fondeo)} · fondeo {signo(data.fondeo_pts)} pts
          </div>
          <ul className="mt-5 flex flex-col gap-1 text-sm">
            {[...bandas].reverse().map((b) => (
              <li
                key={b.clave}
                className={`flex items-center justify-between rounded px-2.5 py-1.5 ${b.clave === regimen.clave ? 'bg-terminal-bg font-bold text-terminal-text' : 'text-terminal-dim'}`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="inline-block h-3 w-3 rounded-full" style={{ background: COLOR[b.clave] }} />
                  {b.etiqueta}
                </span>
                <span className="tabular-nums">{ETIQUETA_BANDA[b.clave]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mb-4">
        <Historial datos={data.historial} bandas={bandas} />
      </div>

      <ComoSeCalcula titulo="¿Cómo se calcula el puntaje?" className="mb-4">
        <p>
          <Formula>puntaje = 100 × Φ( z̄ Liquidez − z̄ Estrés − Fondeo )</Formula>, donde Φ es la normal estándar
          acumulada. Un z-score mide cuántos desvíos está cada serie de su promedio de los últimos 3 años (156
          semanas): 0 es "lo normal" de ese período, +1 es un desvío más holgado. Si todo está en su promedio el
          puntaje da 50.
        </p>
        <p>
          <b className="text-terminal-text">z̄ Liquidez</b> = promedio de cuatro z-scores: liquidez neta de la Fed
          (activos − cuenta del Tesoro − reverse repo), su impulso a 13 semanas, el dólar amplio invertido (dólar
          débil = más liquidez global) y el cambio a 13 semanas de los balances de Fed + BCE + BoJ en dólares.
        </p>
        <p>
          <b className="text-terminal-text">z̄ Estrés</b> = promedio de cuatro z-scores: STLFSI4, NFCI, spread de high
          yield y VIX. Más estrés resta puntaje.
        </p>
        <p>
          <b className="text-terminal-text">Fondeo</b> solo penaliza, nunca suma: promedio de (a) SOFR − IORB por encima
          de 0 (cada 5 puntos básicos cuenta 1, con tope de 3) y (b) la falta de colchón de reservas bancarias (−z de
          reservas cuando es negativo). Es la señal de que el mercado de repo está tenso.
        </p>
        <p>
          <b className="text-terminal-text">Regímenes</b>: Inundación &gt; 80, Expansión 60-80, Neutral 40-60, Ajuste
          20-40, Sequía &lt; 20. "Al próximo régimen" son los puntos que faltan para la banda de arriba; "A Neutral"
          los que faltan (o sobran) para entrar en 40-60.
        </p>
        <p>
          Es un indicador de condiciones de liquidez, no una señal de compra o venta. Los z-scores se recalculan con
          ventana móvil, así que el puntaje histórico es el que se habría visto en cada fecha con esa información.
          Fuente: FRED (Reserva Federal de St. Louis), se actualiza con cada corrida del pipeline.
        </p>
      </ComoSeCalcula>

      <div className="grid gap-4 lg:grid-cols-2">
        <TablaComponentes
          titulo={`Liquidez · z̄ ${signo(data.z_liquidez, 2)}`}
          nota="Más alto = más liquidez. La barra es el z-score a 3 años."
          filas={filas.liquidez}
        />
        <TablaComponentes
          titulo={`Estrés · z̄ ${signo(data.z_estres, 2)}`}
          nota="Más alto = más estrés (resta puntaje)."
          filas={filas.estres}
          malo
        />
      </div>
      {filas.fondeo.length > 0 && (
        <div className="mt-4">
          <TablaComponentes
            titulo={`Fondeo · penalidad −${fmtNum(data.penalidad_fondeo ?? 0, 2)} z`}
            nota="Solo penaliza. Cada fila muestra su aporte a la penalidad (ya con su peso de 50%)."
            filas={filas.fondeo}
          />
        </div>
      )}
    </div>
  )
}
