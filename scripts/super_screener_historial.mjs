// Guarda el puntaje del Super Screener de hoy y recalcula su backtest.
//
// Corre en el workflow "Actualizar datos" DESPUES de generar los JSON y antes
// de validar/commitear. Usa la MISMA lógica que el frontend
// (src/lib/superScreener.js), cargada con el servidor SSR de Vite porque esos
// módulos importan sin extensión.
//
//   node scripts/super_screener_historial.mjs [carpetaPublica] [carpetaEstado]
//
// Lee:     <pub>/{listado,medias,fundamentales,screener,warren_score,rotacion,
//          senales,scanner_setups,figuras,meta}.json
// Estado:  <estado>/super_historial.json  (completo: puntaje + cierre, hasta 400 días)
// Escribe: <pub>/super_historial.json     (liviano: solo puntaje, últimos 60 días)
//          <pub>/backtest_super.json      (resultados por grupo y horizonte)
//
// Si falta algún archivo fuente, no escribe nada y sale con código 0: un fallo
// acá no tiene que frenar la publicación del resto de los datos.

import { createServer } from 'vite'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pub = resolve(process.argv[2] ?? join(raiz, 'public', 'data'))
const estadoDir = resolve(process.argv[3] ?? join(raiz, 'data'))
const DIAS_PUBLICOS = 60

const leer = (dir, nombre, def = null) => {
  const ruta = join(dir, nombre)
  if (!existsSync(ruta)) return def
  try {
    return JSON.parse(readFileSync(ruta, 'utf8'))
  } catch (e) {
    console.warn(`  ! ${nombre} no se pudo leer: ${e.message}`)
    return def
  }
}
const arr = (d) => (Array.isArray(d) ? d : (d?.acciones ?? []))

const REQUERIDOS = ['listado', 'medias', 'fundamentales', 'screener', 'warren_score', 'rotacion', 'senales', 'scanner_setups', 'figuras', 'meta']
const d = {}
for (const n of REQUERIDOS) {
  d[n] = leer(pub, `${n}.json`)
  if (d[n] == null) {
    console.warn(`Super Screener historial: falta ${n}.json, se omite esta corrida.`)
    process.exit(0)
  }
}

const vite = await createServer({ configFile: false, root: raiz, logLevel: 'error', appType: 'custom', server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const { armarSuperScreener } = await vite.ssrLoadModule('/src/lib/superScreener.js')
  const { estadoVacio, agregarSnapshot, calcularBacktest, HORIZONTES } = await vite.ssrLoadModule('/src/lib/superHistorial.js')

  // Misma combinación que useDatosCombinados (listado + medias + fundamentales).
  const mapa = new Map()
  for (const x of arr(d.listado)) mapa.set(x.ticker, { ...x })
  for (const x of arr(d.medias)) mapa.set(x.ticker, { ...(mapa.get(x.ticker) ?? {}), ...x })
  for (const x of arr(d.fundamentales)) mapa.set(x.ticker, { ...(mapa.get(x.ticker) ?? {}), ...x })
  const filasBase = [...mapa.values()]

  const filas = armarSuperScreener({
    listadoRows: filasBase,
    screenerRows: arr(d.screener),
    warrenRows: d.warren_score.tickers ?? [],
    rotacion: d.rotacion,
    senales: d.senales,
    scannerRows: arr(d.scanner_setups),
    figuras: d.figuras.figuras ?? [],
  })
  const precios = new Map(filasBase.filter((r) => r.precio != null).map((r) => [r.ticker, r.precio]))

  // Fecha del snapshot: la de la última corrida, en hora de Buenos Aires.
  const ts = new Date(d.meta.ultima_actualizacion)
  if (Number.isNaN(ts.getTime())) {
    console.warn('Super Screener historial: meta.ultima_actualizacion inválida, se omite.')
    process.exit(0)
  }
  const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(ts)

  const previo = leer(estadoDir, 'super_historial.json') ?? estadoVacio()
  const estado = agregarSnapshot(previo, fecha, filas, precios)

  mkdirSync(estadoDir, { recursive: true })
  mkdirSync(pub, { recursive: true })
  writeFileSync(join(estadoDir, 'super_historial.json'), JSON.stringify(estado))

  // Versión liviana para el frontend: solo puntaje, últimos DIAS_PUBLICOS días.
  const desde = Math.max(0, estado.fechas.length - DIAS_PUBLICOS)
  const liviano = { actualizado: d.meta.ultima_actualizacion, fechas: estado.fechas.slice(desde), tickers: {} }
  for (const [t, v] of Object.entries(estado.tickers)) {
    const p = v.p.slice(desde)
    if (p.some((x) => x != null)) liviano.tickers[t] = { p }
  }
  writeFileSync(join(pub, 'super_historial.json'), JSON.stringify(liviano))

  const bt = calcularBacktest(estado, HORIZONTES)
  writeFileSync(
    join(pub, 'backtest_super.json'),
    JSON.stringify({
      actualizado: d.meta.ultima_actualizacion,
      ...bt,
      metodologia:
        'Cada corrida guarda el puntaje del Super Screener (pesos y cortes de fábrica, sin ajuste de mercado) y el cierre. ' +
        'Para cada día y ticker se mide el retorno a N ruedas del snapshot (entrada = cierre del día del snapshot) y se agrupa por veredicto. ' +
        'Exceso = retorno menos el de SPY en la misma ventana. Las ventanas se superponen entre días: las muestras no son independientes.',
    }),
  )
  console.log(`Super Screener historial: ${fecha}, ${filas.length} tickers, ${estado.fechas.length} día(s) acumulado(s).`)
  try {
    const { publish } = await import('./radar.mjs')
    publish(d, filas, pub, estadoDir, join(raiz,'.radar-bars'))
  } catch (error) {
    console.error('No se pudo actualizar Radar', error)
    process.exitCode = 1
  }
} finally {
  await vite.close()
}
