import { useEffect, useRef, useState } from 'react'
import { useWatchlist } from '../lib/watchlist'
import { useClasificacion } from '../lib/clasificacion'
import { parsearExcelTickers, descargarTickersXlsx } from '../lib/excel'
import { getPat, setPat, patRecordado, agregarTickerRemoto } from '../lib/githubApi'
import { exportarConfig, parsearConfig } from '../lib/configBackup'
import { useNotas } from '../lib/notas'
import { useVistasSuper } from '../lib/vistasSuper'
import { useTickersNoticias } from '../lib/noticiasSeguimiento'
import { inputModalCls } from '../lib/estilos'
import Modal from './Modal'

const btn =
  'rounded border border-terminal-border bg-terminal-panel px-2.5 py-1 hover:border-terminal-accent hover:text-terminal-text'

function ModalConfigPat({ onClose }) {
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(Boolean(getPat()))
  const [recordar, setRecordar] = useState(patRecordado())

  const guardar = () => {
    setPat(valor, { recordar })
    setGuardado(Boolean(valor.trim()))
    setValor('')
  }

  const borrar = () => {
    setPat('')
    setGuardado(false)
    setValor('')
  }

  // Cambiar el checkbox con un token ya guardado lo mueve de almacenamiento
  // sin tener que volver a pegarlo.
  const cambiarRecordar = (v) => {
    setRecordar(v)
    const actual = getPat()
    if (actual) setPat(actual, { recordar: v })
  }

  return (
    <Modal onClose={onClose} titulo="Alta/baja automática de tickers">
      <p className="mb-3 text-xs leading-relaxed text-terminal-dim">
        Con un GitHub token configurado, al apretar <b>Agregar</b> la app suma el ticker a{' '}
        <code>data/tickers.xlsx</code> del repo y dispara "Actualizar datos" sola. También podés
        sacar un ticker para siempre (ej. se deslistó, ya no te interesa) desde el botón ✏️ de
        cada fila en Listado/Fundamentales — no hace falta descargar el Excel ni tocar nada a
        mano. El token se guarda solo en este navegador y se usa únicamente para llamar a la API
        de GitHub.
      </p>
      <p className="mb-3 text-xs text-terminal-dim">
        Necesitás un{' '}
        <a
          href="https://github.com/settings/tokens?type=beta"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-terminal-accent"
        >
          fine-grained token
        </a>{' '}
        sobre el repo <code>facubelini/stock-lens</code> con permisos <b>Contents: Read and
        write</b> y <b>Actions: Read and write</b>.
      </p>

      {guardado && (
        <p className="mb-2 text-xs text-terminal-accent">
          ✓ Token configurado {recordar ? 'en este dispositivo (recordado)' : 'solo para esta pestaña'}.
        </p>
      )}

      <label className="block text-xs text-terminal-dim">
        Token
        <input
          type="password"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="github_pat_..."
          autoComplete="off"
          className={inputModalCls}
          data-autofocus
        />
      </label>

      <label className="mt-2 flex cursor-pointer select-none items-start gap-1.5 text-xs text-terminal-dim">
        <input
          type="checkbox"
          checked={recordar}
          onChange={(e) => cambiarRecordar(e.target.checked)}
          className="mt-0.5 accent-terminal-accent"
        />
        <span>
          Recordar en este dispositivo. Sin tildar, el token vive solo en esta pestaña
          (sessionStorage) y se borra al cerrarla — más seguro si la compu es compartida.
        </span>
      </label>

      <div className="mt-3 flex items-center justify-between gap-2">
        {guardado ? (
          <button
            type="button"
            onClick={borrar}
            className="rounded border border-terminal-border px-2.5 py-1.5 text-xs text-terminal-dim hover:border-terminal-down hover:text-terminal-down"
          >
            Borrar token
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-terminal-border px-2.5 py-1.5 text-xs text-terminal-dim hover:text-terminal-text"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={guardar}
            disabled={!valor.trim()}
            className="rounded bg-terminal-accent px-2.5 py-1.5 text-xs font-semibold text-black hover:opacity-90 disabled:opacity-40"
          >
            Guardar
          </button>
        </div>
      </div>
    </Modal>
  )
}

// Barra global: armar "Mi lista" cargando un Excel o agregando tickers a mano.
export default function WatchlistBar() {
  const { watchlist, setWatchlist, limpiar, agregar } = useWatchlist()
  const { overrides, setOverride } = useClasificacion()
  const { notas, reemplazarTodas: restaurarNotas } = useNotas()
  const { vistas, reemplazarTodas: restaurarVistas } = useVistasSuper()
  const { tickers: tickersNoticias, reemplazarTodos: restaurarNoticias } = useTickersNoticias()
  const inputRef = useRef(null)
  const inputBackupRef = useRef(null)
  const [error, setError] = useState(null)
  const [nuevo, setNuevo] = useState('')
  const [mostrarConfig, setMostrarConfig] = useState(false)
  const [menuAbierto, setMenuAbierto] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!menuAbierto) return undefined
    const fuera = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuAbierto(false)
    }
    const esc = (e) => e.key === 'Escape' && setMenuAbierto(false)
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', esc)
    }
  }, [menuAbierto])
  const [estadoAlta, setEstadoAlta] = useState(null) // { tipo: 'cargando'|'ok'|'error', ticker, texto }
  const [estadoBackup, setEstadoBackup] = useState(null) // { tipo: 'ok'|'error', texto }

  const onFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    try {
      const { filas, errores } = await parsearExcelTickers(file)
      if (errores.length) setError(errores[0])
      else setWatchlist(filas)
    } catch (err) {
      setError('No se pudo leer el archivo: ' + err.message)
    } finally {
      e.target.value = ''
    }
  }

  const onAgregar = async (e) => {
    e.preventDefault()
    const tk = nuevo.trim().toUpperCase()
    if (!tk) return
    agregar(tk)
    setNuevo('')

    if (!getPat()) {
      setEstadoAlta(null)
      return
    }

    setEstadoAlta({ tipo: 'cargando', ticker: tk })
    try {
      const r = await agregarTickerRemoto(tk)
      setEstadoAlta({
        tipo: 'ok',
        ticker: tk,
        texto: r.agregado
          ? 'agregado al repo, la actualización de datos ya arrancó — tarda ~10 min en correr + hasta 10 min más de caché, no va a aparecer al toque en las tablas ni en el buscador (Ctrl+K).'
          : 'ya estaba en tickers.xlsx.',
      })
    } catch (err) {
      setEstadoAlta({ tipo: 'error', ticker: tk, texto: err.message })
    }
  }

  const onImportarConfig = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const texto = await file.text()
      const { watchlist: wl, clasificacion, notas: nt, vistas: vs, noticias: ns } = parsearConfig(texto)
      if (wl) setWatchlist(wl)
      for (const [tk, campos] of Object.entries(clasificacion)) setOverride(tk, campos)
      if (Object.keys(nt).length) restaurarNotas(nt)
      if (vs.length) restaurarVistas(vs)
      if (ns.length) restaurarNoticias(ns)
      setEstadoBackup({
        tipo: 'ok',
        texto: `Restaurado${wl ? `: ${wl.length} tickers en tu lista` : ''}${
          Object.keys(clasificacion).length ? `, ${Object.keys(clasificacion).length} clasificaciones` : ''
        }.`,
      })
    } catch (err) {
      setEstadoBackup({ tipo: 'error', texto: 'No se pudo leer el archivo: ' + err.message })
    } finally {
      e.target.value = ''
    }
  }

  const itemMenu =
    'block w-full rounded px-3 py-1.5 text-left text-xs text-terminal-dim hover:bg-terminal-panel2 hover:text-terminal-text'

  return (
    <div className="border-b border-terminal-border bg-terminal-panel/50">
      <div className="flex w-full flex-wrap items-center gap-2 px-4 py-1.5 text-xs text-terminal-dim">
        <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" onChange={onFile} className="hidden" />
        <input
          ref={inputBackupRef}
          type="file"
          accept="application/json,.json"
          onChange={onImportarConfig}
          className="hidden"
        />

        {/* Alta manual de un ticker */}
        <form onSubmit={onAgregar} className="flex items-center gap-1">
          <input
            value={nuevo}
            onChange={(e) => setNuevo(e.target.value)}
            placeholder="+ ticker (ej. AAPL)"
            aria-label="Agregar ticker a mi lista"
            className="w-36 rounded border border-terminal-border bg-terminal-panel px-2 py-1 text-terminal-text focus:border-terminal-accent focus:outline-none"
          />
          <button type="submit" className={btn}>
            Agregar
          </button>
        </form>

        {watchlist && (
          <span className="text-terminal-text">
            Mi lista: <b>{watchlist.length}</b> tickers
          </span>
        )}

        {/* Menú "Mi lista": todo lo que no es de uso diario */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            className={btn}
            aria-haspopup="true"
            aria-expanded={menuAbierto}
            onClick={() => setMenuAbierto((v) => !v)}
          >
            ⚙ Mi lista y respaldo ▾
          </button>
          {menuAbierto && (
            <div className="absolute left-0 top-full z-40 mt-1 w-60 rounded-lg border border-terminal-border bg-terminal-panel p-1 shadow-xl">
              <button type="button" className={itemMenu} onClick={() => { setMenuAbierto(false); inputRef.current?.click() }}>
                📄 Cargar Excel
              </button>
              <button
                type="button"
                className={itemMenu}
                onClick={() => { setMenuAbierto(false); setMostrarConfig(true) }}
                title="Configurar alta automática de tickers"
              >
                {getPat() ? '🔑 Alta automática: ON' : '🔑 Configurar alta automática'}
              </button>
              <button
                type="button"
                className={itemMenu}
                onClick={() => { setMenuAbierto(false); exportarConfig(watchlist, overrides, { notas, vistas, noticias: tickersNoticias }) }}
                title="Descarga tu lista, clasificaciones, notas y vistas guardadas en un JSON (sin el token, no incluye credenciales)"
              >
                ⬇ Backup config
              </button>
              <button
                type="button"
                className={itemMenu}
                onClick={() => { setMenuAbierto(false); inputBackupRef.current?.click() }}
                title="Restaura tu lista + clasificaciones desde un JSON exportado con Backup config"
              >
                ⬆ Restaurar config
              </button>
              {watchlist && (
                <>
                  <button type="button" className={itemMenu} onClick={() => { setMenuAbierto(false); descargarTickersXlsx(watchlist) }}>
                    ⬇ tickers.xlsx
                  </button>
                  <button
                    type="button"
                    className={`${itemMenu} hover:!text-terminal-down`}
                    onClick={() => { setMenuAbierto(false); limpiar() }}
                  >
                    ✕ Quitar lista
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {!watchlist && (
          <span className="hidden md:inline">
            Armá <b>tu lista de seguimiento</b> (se usa en <b>Mi Cartera</b>, se guarda en tu navegador).
          </span>
        )}

        {error && <span className="text-terminal-down">{error}</span>}

        {estadoAlta && (
          <span
            className={
              estadoAlta.tipo === 'error'
                ? 'text-terminal-down'
                : estadoAlta.tipo === 'ok'
                  ? 'text-terminal-accent'
                  : 'text-terminal-dim'
            }
          >
            {estadoAlta.tipo === 'cargando'
              ? `Publicando ${estadoAlta.ticker}…`
              : `${estadoAlta.ticker}: ${estadoAlta.texto}`}
          </span>
        )}

        {estadoBackup && (
          <span className={estadoBackup.tipo === 'error' ? 'text-terminal-down' : 'text-terminal-accent'}>
            {estadoBackup.texto}
          </span>
        )}
      </div>

      {mostrarConfig && <ModalConfigPat onClose={() => setMostrarConfig(false)} />}
    </div>
  )
}
