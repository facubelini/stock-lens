import { useMemo, useState } from 'react'
import { useFilas } from '../lib/useFilas'
import { useTabla } from '../lib/useTabla'
import { usePins } from '../lib/usePins'
import { exportarCSV } from '../lib/csv'
import { medianaDe } from '../lib/benchmarks'
import { GLOSARIO_POR_CLAVE } from '../lib/glosario'
import {
  RATIOS,
  RATIOS_ANALISTAS,
  RATIO_POR_CLAVE,
  RECOMENDACION_LABEL,
  renderRatio,
  valorRatio,
  monedaNoUsd,
} from '../lib/ratios'
import Controles from '../components/Controles'
import Tabla from '../components/Tabla'
import EditorClasificacion from '../components/EditorClasificacion'
import FiltrosRango, { aplicarFiltrosRango } from '../components/FiltrosRango'
import Leyenda from '../components/Leyenda'
import Glosario from '../components/Glosario'
import EstimadoTag from '../components/EstimadoTag'
import { columnaPin, columnaTicker } from '../components/columnas'
import { TablaSkeleton, MensajeError, Vacio } from '../components/Estados'
import { estiloValor, fmtPct } from '../lib/formato'

const CAMPOS = ['ticker', 'nombre']
const ayudaDe = (key) => GLOSARIO_POR_CLAVE[key]?.def

// Wrapper con max-width + title: algunos CEDEAR (.BA) traen ratios con
// magnitudes gigantescas (denominados en pesos) que si no, ensanchan toda la
// columna. Se trunca visualmente y se puede ver el valor completo al pasar el mouse.
const valorAcotado = (texto) => (
  <span className="block max-w-[85px] truncate" title={texto}>
    {texto}
  </span>
)

// Columna generada desde la definicion compartida de src/lib/ratios.js. El
// market cap se ordena/filtra en USD (market_cap_usd) para no mezclar pesos
// con dolares.
const colRatio = (def) => ({
  key: def.key,
  label: def.label,
  align: 'right',
  valor: (r) => valorRatio(def, r),
  estilo: def.estilo ? (r) => def.estilo(r[def.key]) : undefined,
  render: (r) => (def.esCap ? renderRatio(def, r) : valorAcotado(renderRatio(def, r))),
  valorCSV: (r) => valorRatio(def, r),
  ayuda: def.esCap
    ? `${ayudaDe(def.key) ?? ''} En USD (convertido si la acción cotiza en otra moneda).`.trim()
    : ayudaDe(def.key),
})

// Moneda de cotización cuando no es USD (ratios mixtos llegan en null desde el pipeline).
const extraMoneda = (r) => {
  const m = monedaNoUsd(r)
  return m ? (
    <span
      className="rounded bg-terminal-panel2 px-1 text-[10px] font-normal text-terminal-dim"
      title={`Cotiza en ${m}. Los ratios que mezclan monedas (ej. precio en ${m} vs. balance en USD) vienen en N/D.`}
    >
      {m}
    </span>
  ) : null
}

const columnas = [
  columnaTicker({ extra: extraMoneda }),
  {
    key: 'nombre',
    label: 'Empresa',
    align: 'left',
    valor: (r) => r.nombre,
    render: (r) => (
      <span className="block max-w-[95px] truncate text-terminal-dim" title={r.nombre}>
        {r.nombre || '—'}
      </span>
    ),
  },
  {
    key: 'sector',
    label: 'Sector',
    align: 'left',
    valor: (r) => r.sector,
    render: (r) => (
      <span className="block max-w-[64px] truncate text-terminal-dim" title={r.sector}>
        {r.sector || '—'}
      </span>
    ),
  },
  ...RATIOS.map(colRatio),
  {
    ...colRatio({ ...RATIOS_ANALISTAS[0], label: 'Precio obj.' }),
    render: (r) => {
      const v = valorAcotado(renderRatio(RATIOS_ANALISTAS[0], r))
      return r.objetivo_estimado ? <EstimadoTag it={r.objetivo_estimado}>{v}</EstimadoTag> : v
    },
  },
  {
    ...colRatio(RATIOS_ANALISTAS[1]),
    estilo: (r) => estiloValor(r.upside_pct, 25),
    render: (r) => {
      const v = valorAcotado(fmtPct(r.upside_pct, { signo: true }))
      return r.objetivo_estimado ? <EstimadoTag it={r.objetivo_estimado}>{v}</EstimadoTag> : v
    },
  },
  {
    key: 'recommendation_key',
    label: 'Recom.',
    align: 'left',
    valor: (r) => r.recommendation_key,
    render: (r) => valorAcotado(RECOMENDACION_LABEL[r.recommendation_key] ?? '—'),
    valorCSV: (r) => RECOMENDACION_LABEL[r.recommendation_key] ?? '',
    ayuda: ayudaDe('recommendation_key'),
  },
]

// Claves numéricas para la fila de mediana por industria (benchmark).
const CLAVES_BENCH = [...RATIOS, ...RATIOS_ANALISTAS].map((r) => r.key)

// Fila de resumen: mediana de cada ratio dentro de la industria (parámetro real del grupo).
function resumenGrupo(industria, fs, cols) {
  const med = {}
  for (const k of CLAVES_BENCH) med[k] = medianaDe(fs, (f) => valorRatio(RATIO_POR_CLAVE[k], f))
  return (
    <tr className="border-t-2 border-terminal-border bg-terminal-panel2">
      {cols.map((c) => {
        if (c.key === '_pin') return <td key={c.key} />
        if (c.key === 'ticker')
          return (
            <td key={c.key} className="px-1.5 py-2 font-semibold text-terminal-accent">
              <span className="block max-w-[90px] truncate" title={industria}>
                {industria}
              </span>
            </td>
          )
        if (c.key === 'nombre')
          return (
            <td key={c.key} className="whitespace-nowrap px-1.5 py-2 text-terminal-dim">
              mediana · n={fs.length}
            </td>
          )
        if (CLAVES_BENCH.includes(c.key))
          return (
            <td key={c.key} className="px-1.5 py-2 text-right tabular text-terminal-info">
              {c.render ? c.render(med) : ''}
            </td>
          )
        return <td key={c.key} />
      })}
    </tr>
  )
}

export default function Fundamentales() {
  const { filas, cargando, error } = useFilas('fundamentales.json')
  const { pins, isPinned, toggle } = usePins()
  const [agrupar, setAgrupar] = useState(true)
  const t = useTabla(filas, {
    camposBusqueda: CAMPOS,
    // Tabla.jsx ordena con col.valor: para market_cap es el valor en USD.
    ordenInicial: { key: 'market_cap', dir: 'desc' },
  })

  const [rangos, setRangos] = useState({})
  const setRango = (clave, campo, valor) =>
    setRangos((prev) => ({ ...prev, [clave]: { ...(prev[clave] ?? { min: '', max: '' }), [campo]: valor } }))
  const limpiarRangos = () => setRangos({})
  const filasFinal = useMemo(() => aplicarFiltrosRango(t.filtradas, rangos), [t.filtradas, rangos])

  const columnasConPin = useMemo(
    () => [
      columnaPin(isPinned, toggle),
      {
        key: '_editar',
        label: '',
        align: 'center',
        sortable: false,
        csv: false,
        tdClass: 'w-6 px-0.5',
        render: (r) => (
          <EditorClasificacion
            ticker={r.ticker}
            industria={r.industria}
            sector={r.sector}
            industrias={t.industrias}
            sectores={t.sectores}
          />
        ),
      },
      ...columnas,
    ],
    [isPinned, toggle, t.industrias, t.sectores],
  )

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-lg font-bold text-terminal-text">Fundamentales</h1>
        <p className="text-xs text-terminal-dim">
          Múltiplos y métricas por empresa (<code>N/D</code> si falta el dato). Pasá el mouse por
          el <span className="text-terminal-dim">ⓘ</span> de cada columna para ver qué significa.
          Con <b>Agrupar por industria</b> ves la <b>mediana de cada grupo</b> como referencia.
          Market cap en USD; si una acción cotiza en otra moneda se marca al lado del ticker.
        </p>
      </div>

      <Glosario />

      <FiltrosRango rangos={rangos} setRango={setRango} onLimpiar={limpiarRangos} />

      <Controles
        busqueda={t.busqueda}
        setBusqueda={t.setBusqueda}
        pais={t.pais}
        setPais={t.setPais}
        paises={t.paises}
        industria={t.industria}
        setIndustria={t.setIndustria}
        industrias={t.industrias}
        sector={t.sector}
        setSector={t.setSector}
        sectores={t.sectores}
        agrupar={agrupar}
        setAgrupar={setAgrupar}
        onExportCSV={() => exportarCSV('stock-lens-fundamentales.csv', columnas, filasFinal)}
        total={filas.length}
        mostrados={filasFinal.length}
      />

      <Leyenda />

      {cargando ? (
        <TablaSkeleton columnas={11} />
      ) : error ? (
        <MensajeError mensaje={error} />
      ) : filasFinal.length === 0 ? (
        <Vacio texto="Ninguna acción cumple los filtros de rango actuales." />
      ) : (
        <Tabla
          columnas={columnasConPin}
          filas={filasFinal}
          sortKey={t.sortKey}
          sortDir={t.sortDir}
          onSort={t.ordenar}
          agrupar={agrupar}
          resumenGrupo={agrupar ? resumenGrupo : undefined}
          pins={pins}
        />
      )}
    </div>
  )
}
