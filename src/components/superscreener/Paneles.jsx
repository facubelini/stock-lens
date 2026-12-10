import { useState } from 'react'
import { useJson } from '../../lib/useJson'
import { useVistasSuper, FILTROS_VACIOS } from '../../lib/vistasSuper'
import { selectCls, inputCls } from '../../lib/estilos'
import Backtest from '../Backtest'
import { TablaEvidenciaMultiple } from '../BadgeEvidencia'
import { FUENTES, CORTES_SUPER, pesosEfectivos } from '../../lib/superScreener'
import { usePrefsSuper } from '../../lib/pesosSuper'
import ComoSeCalcula, { Formula } from '../ComoSeCalcula'
import { fmtNum } from '../../lib/formato'

const COLOR_NIVEL = { favorable: '#22c55e', mixto: '#f5a524', defensivo: '#ef4444' }

// Contexto de mercado: muestra el régimen y el ajuste que aplica a los cortes.
export function PanelMercado({ mercado }) {
  const { mercado: aplicar, setMercado } = usePrefsSuper()
  if (!mercado?.nivel) return null
  const color = COLOR_NIVEL[mercado.nivel]
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2 text-xs">
      <span className="text-terminal-dim">
        🌡️ Régimen de mercado:{' '}
        <b style={{ color }}>
          {fmtNum(mercado.score, 1)}/{mercado.max} · {mercado.nivel}
        </b>
      </span>
      <span className="text-terminal-dim">
        {mercado.ajuste === 0
          ? 'Mercado favorable: los cortes de compra no se tocan.'
          : aplicar
            ? `Cortes de Compra endurecidos +${mercado.ajuste} puntos (Compra ≥ ${CORTES_SUPER.compra + mercado.ajuste}, Compra fuerte ≥ ${CORTES_SUPER.fuerte + mercado.ajuste}).`
            : 'Ajuste de mercado desactivado.'}
      </span>
      {mercado.ajuste > 0 && (
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-terminal-dim">
          <input type="checkbox" checked={aplicar} onChange={(e) => setMercado(e.target.checked)} />
          Aplicar contexto de mercado
        </label>
      )}
    </div>
  )
}

// Pesos de cada fuente, editables y guardados en el navegador.
export function PanelPesos() {
  const { pesos, personalizado, setPeso, resetPesos } = usePrefsSuper()
  const efectivos = pesosEfectivos(pesos)
  return (
    <details className="mb-3 rounded-lg border border-terminal-border bg-terminal-panel">
      <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold text-terminal-text hover:text-terminal-accent">
        ⚙ Ajustar pesos de cada screener{' '}
        {personalizado && <span className="ml-1 rounded bg-terminal-accent/20 px-1.5 py-0.5 text-[10px] text-terminal-accent">personalizado</span>}
      </summary>
      <div className="border-t border-terminal-border px-3 py-3">
        <p className="mb-3 text-[11px] leading-relaxed text-terminal-dim">
          Cuánto pesa cada fuente en el puntaje: <Formula>Σ(peso × voto) ÷ Σ(peso)</Formula>. En 0 la fuente se ignora.
          Se guarda en tu navegador y vale para toda la app (ficha y Lista general). El historial y el backtest siempre
          usan los pesos de fábrica.
        </p>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
          {FUENTES.map((f) => {
            const cambiado = efectivos[f.clave] !== f.peso
            return (
              <label key={f.clave} className="flex items-center gap-3 text-xs">
                <span className="w-44 shrink-0 text-terminal-text">{f.label}</span>
                <input
                  type="range"
                  min="0"
                  max="3"
                  step="0.25"
                  value={efectivos[f.clave]}
                  onChange={(e) => setPeso(f.clave, Number(e.target.value))}
                  className="flex-1 accent-terminal-accent"
                  aria-label={`Peso de ${f.label}`}
                />
                <span className={`w-16 text-right tabular ${cambiado ? 'font-semibold text-terminal-accent' : 'text-terminal-dim'}`}>
                  {efectivos[f.clave]}
                  {cambiado && <span className="text-[10px] text-terminal-dim"> (def. {f.peso})</span>}
                </span>
              </label>
            )
          })}
        </div>
        <button
          type="button"
          onClick={resetPesos}
          disabled={!personalizado}
          className="mt-3 rounded border border-terminal-border px-2.5 py-1 text-xs text-terminal-dim hover:text-terminal-text disabled:opacity-40"
        >
          ↺ Volver a los pesos de fábrica
        </button>
      </div>
    </details>
  )
}

const GRUPOS = [
  ['Compra fuerte', '#22c55e'],
  ['Compra', '#4ade80'],
  ['Neutral', '#94a3b8'],
  ['Evitar', '#ef4444'],
]

const fmtP = (v, signo = true) => (v == null ? '—' : `${signo && v > 0 ? '+' : ''}${fmtNum(v, 2)}%`)

// Backtest hacia adelante: qué rindió cada grupo N ruedas después.
export function PanelBacktest() {
  const { data: bt, cargando } = useJson('backtest_super.json')
  const dias = bt?.dias_historial ?? 0
  const hs = bt?.horizontes ?? [5, 10, 20]
  const primero = hs[0]
  const hayMuestras = bt && hs.some((h) => bt.resultados?.[h]?.base?.n > 0)

  return (
    <div className="mt-6 rounded-lg border border-terminal-border bg-terminal-panel p-3">
      <h2 className="mb-1 text-sm font-semibold text-terminal-text">📈 ¿Funciona? Backtest hacia adelante</h2>
      <p className="mb-2 text-[11px] leading-relaxed text-terminal-dim">
        Cada corrida del pipeline guarda el puntaje y el cierre; con los días acumulados se mide qué rindió cada grupo N
        ruedas después. No se reconstruye el pasado (varias fuentes no guardan su estado histórico), así que arranca
        vacío y se va llenando solo.
      </p>

      {cargando ? (
        <p className="text-xs text-terminal-dim">Cargando…</p>
      ) : !bt ? (
        <p className="text-xs text-terminal-warn">
          Todavía no hay historial: el archivo aparece después de la primera corrida del pipeline con esta función.
        </p>
      ) : !hayMuestras ? (
        <p className="text-xs text-terminal-warn">
          Historial acumulado: <b>{dias}</b> {dias === 1 ? 'día' : 'días'}
          {bt.primera_fecha ? ` (desde ${bt.primera_fecha})` : ''}. El primer resultado ({primero} ruedas) aparece cuando
          haya más de {primero} días guardados.
        </p>
      ) : (
        <>
          <p className="mb-2 text-[11px] text-terminal-dim">
            Historial: <b className="text-terminal-text">{dias}</b> días ({bt.primera_fecha} → {bt.ultima_fecha}).
            {bt.benchmark ? ` Exceso medido contra ${bt.benchmark}.` : ''}
          </p>
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-xs">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-terminal-dim">
                  <th className="px-2 py-1.5">Grupo</th>
                  {hs.map((h) => (
                    <th key={h} className="px-2 py-1.5 text-right" colSpan={1}>
                      A {h} ruedas
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...GRUPOS, ['Todos (base)', '#c9d4e0']].map(([g, color]) => (
                  <tr key={g} className="border-t border-terminal-border">
                    <td className="px-2 py-1.5 font-semibold" style={{ color }}>
                      {g}
                    </td>
                    {hs.map((h) => {
                      const r = g.startsWith('Todos') ? bt.resultados[h].base : bt.resultados[h].grupos[g]
                      return (
                        <td key={h} className="px-2 py-1.5 text-right tabular">
                          {r.n === 0 ? (
                            <span className="text-terminal-dim">sin muestras</span>
                          ) : (
                            <span title={`${r.n} observaciones · mediana ${fmtP(r.mediana)} · ${r.pct_positivos}% positivos`}>
                              {fmtP(r.media)}
                              {r.exceso_medio != null && (
                                <span className="ml-1 text-[10px] text-terminal-dim">(vs SPY {fmtP(r.exceso_medio)})</span>
                              )}
                              <span className="ml-1 text-[10px] text-terminal-dim">n={r.n}</span>
                            </span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr className="border-t border-terminal-border">
                  <td className="px-2 py-1.5 text-terminal-dim" title="Correlación entre el puntaje y el retorno posterior (-1 a 1)">
                    Correlación puntaje ↔ retorno
                  </td>
                  {hs.map((h) => (
                    <td key={h} className="px-2 py-1.5 text-right tabular text-terminal-text">
                      {bt.resultados[h].correlacion == null ? '—' : fmtNum(bt.resultados[h].correlacion, 3)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <ComoSeCalcula titulo="Cómo leer este backtest" className="mt-3">
            <p>
              <b className="text-terminal-text">Media</b>: retorno promedio (%) desde el cierre del día del puntaje hasta N
              ruedas después. <b className="text-terminal-text">vs SPY</b>: ese retorno menos el de SPY en la misma
              ventana. <b className="text-terminal-text">n</b>: observaciones (ticker × día).
            </p>
            <p>
              Si el puntaje sirve, <b>Compra fuerte</b> debería rendir más que <b>Todos</b> y <b>Evitar</b> menos, con
              correlación positiva. Las ventanas se superponen entre días, por lo que las observaciones no son
              independientes: con pocos días de historial el resultado es ruido, no evidencia.
            </p>
          </ComoSeCalcula>
        </>
      )}
    </div>
  )
}

// Celda de la tabla: cambio del puntaje vs hace 5 ruedas y racha en Compra.
export function CeldaTendencia({ t }) {
  if (!t || t.delta == null) return <span className="text-terminal-dim">—</span>
  const color = t.delta > 0 ? 'text-terminal-up' : t.delta < 0 ? 'text-terminal-down' : 'text-terminal-dim'
  return (
    <span className="whitespace-nowrap tabular" title={`Puntaje hace 5 ruedas: ${t.previo}. ${t.diasEnCompra ? `Lleva ${t.diasEnCompra} día(s) seguidos en Compra o más.` : 'No está en Compra.'}`}>
      <b className={color}>
        {t.delta > 0 ? '▲' : t.delta < 0 ? '▼' : '='}
        {t.delta > 0 ? '+' : ''}
        {Math.round(t.delta)}
      </b>
      {t.diasEnCompra > 0 && <span className="ml-1 text-[10px] text-terminal-dim">{t.diasEnCompra}d</span>}
    </span>
  )
}

// Evidencia histórica (5 años) de las fuentes que se pueden backtestear con
// precios pasados. Son backtests mensuales que ya existen en el sitio; acá se
// juntan para ver si cada fuente le gana al "cualquier día".
export function PanelEvidencia() {
  return (
    <div className="mt-6">
      <h2 className="mb-1 text-sm font-semibold text-terminal-text">📚 Evidencia histórica de cada fuente (5 años)</h2>
      <p className="text-[11px] leading-relaxed text-terminal-dim">
        El puntaje completo todavía no se puede backtestear hacia atrás (ver más abajo), pero tres de sus fuentes sí. Mirá
        siempre contra la fila <b>"Cualquier día"</b>: si un grupo no la supera claramente, esa fuente no está aportando ventaja.
        Tené en cuenta el sesgo de supervivencia que avisa cada tabla.
      </p>
      <Backtest tipo="screener" />
      <Backtest tipo="score" />
      <div className="mt-6">
        <TablaEvidenciaMultiple ruta={['warren_bucket']} etiquetas={['<40', '40-60', '60-70', '70-80', '≥80']} horizonte={20} titulo="Warren Score" />
      </div>
    </div>
  )
}

// Vistas guardadas: nombre + filtros de la tabla.
export function BarraVistas({ filtros, aplicar }) {
  const { vistas, guardar, borrar } = useVistasSuper()
  const [nombre, setNombre] = useState('')
  const [elegida, setElegida] = useState('')
  const hayFiltros = Boolean(filtros.busqueda || filtros.minAFavor || filtros.etiqueta || filtros.soloFavoritos)

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
      <select
        value={elegida}
        aria-label="Vistas guardadas"
        onChange={(e) => {
          const v = vistas.find((x) => x.nombre === e.target.value)
          setElegida(e.target.value)
          aplicar(v ? v.filtros : FILTROS_VACIOS)
        }}
        className={selectCls}
      >
        <option value="">📑 Vistas guardadas{vistas.length ? ` (${vistas.length})` : ''}</option>
        {vistas.map((v) => (
          <option key={v.id} value={v.nombre}>
            {v.nombre}
          </option>
        ))}
      </select>
      {elegida && (
        <button
          type="button"
          onClick={() => {
            borrar(elegida)
            setElegida('')
          }}
          className="rounded border border-terminal-border px-2 py-1 text-terminal-dim hover:border-terminal-down hover:text-terminal-down"
          title="Borrar la vista elegida"
        >
          🗑 Borrar
        </button>
      )}
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault()
          if (!nombre.trim()) return
          guardar(nombre, filtros)
          setElegida(nombre.trim().slice(0, 40))
          setNombre('')
        }}
      >
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder={hayFiltros ? 'Nombre para guardar estos filtros' : 'Aplicá filtros y dales un nombre'}
          aria-label="Nombre de la vista"
          maxLength={40}
          className={`${inputCls} w-60`}
        />
        <button type="submit" disabled={!nombre.trim()} className="rounded border border-terminal-border px-2 py-1 text-terminal-dim hover:text-terminal-text disabled:opacity-40">
          💾 Guardar vista
        </button>
      </form>
    </div>
  )
}
