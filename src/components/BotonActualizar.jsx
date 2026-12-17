import { useEffect, useRef, useState } from 'react'
import { getPat, dispararActualizacionDatos, ultimaCorridaManual } from '../lib/githubApi'

// Boton "🔄 Actualizar ahora" (dispara el workflow "Actualizar datos" fuera
// del cron) y seguimiento hasta que los datos nuevos estan publicados:
//   1. dispara el workflow;
//   2. consulta la corrida (con el token) hasta que termina;
//   3. consulta meta.json publicado (sin cache) hasta que cambie la fecha;
//   4. ofrece recargar la pagina para ver los datos nuevos.
// Antes solo decia "disparada" y no avisaba si fallaba ni cuando estaba listo.
// Compartido por Screener tecnico y Scanner.
const CADA_MS = 15_000
const ESPERA_CORRIDA_MS = 25 * 60_000
const ESPERA_PUBLICACION_MS = 8 * 60_000

const dormir = (ms, signal) =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true })
  })

async function metaPublicada() {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}data/meta.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return null
    const m = await r.json()
    const t = new Date(m.ultima_actualizacion).getTime()
    return Number.isNaN(t) ? null : t
  } catch {
    return null
  }
}

const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`

export default function BotonActualizar() {
  // tipo: 'cargando' (disparando) | 'corriendo' | 'publicando' | 'listo' | 'sin-cambios' | 'ok' | 'error'
  const [estado, setEstado] = useState(null)
  const abortar = useRef(null)
  useEffect(() => () => abortar.current?.abort(), [])

  const onRefrescar = async () => {
    if (!getPat()) {
      setEstado({
        tipo: 'error',
        texto:
          'Falta el GitHub token. Configuralo con "🔑 Configurar auto" (barra superior) y probá de nuevo. Sin "recordar en este dispositivo" el token vive solo en la pestaña donde lo cargaste.',
      })
      return
    }
    abortar.current?.abort()
    const ctl = new AbortController()
    abortar.current = ctl
    const { signal } = ctl
    const inicio = Date.now()
    const metaAntes = await metaPublicada()
    setEstado({ tipo: 'cargando' })
    try {
      await dispararActualizacionDatos()

      // 2. esperar a que el pipeline termine
      let corrida = null
      while (!signal.aborted && Date.now() - inicio < ESPERA_CORRIDA_MS) {
        await dormir(CADA_MS, signal)
        if (signal.aborted) return
        corrida = await ultimaCorridaManual(inicio).catch(() => corrida)
        setEstado({ tipo: 'corriendo', texto: `Corriendo el pipeline… ${mmss(Date.now() - inicio)}`, url: corrida?.url })
        if (corrida?.estado === 'completed') break
      }
      if (signal.aborted) return
      if (!corrida || corrida.estado !== 'completed') {
        setEstado({
          tipo: 'ok',
          texto: 'El pipeline sigue corriendo (tarda más de lo normal). Los datos aparecen solos cuando termina.',
          url: corrida?.url,
        })
        return
      }
      if (corrida.conclusion !== 'success') {
        setEstado({
          tipo: 'error',
          texto: `El pipeline terminó con error (${corrida.conclusion}). Los datos publicados no cambiaron.`,
          url: corrida.url,
        })
        return
      }

      // 3. esperar el deploy: meta.json publicado con fecha nueva
      const finCorrida = Date.now()
      while (!signal.aborted && Date.now() - finCorrida < ESPERA_PUBLICACION_MS) {
        const t = await metaPublicada()
        if (t != null && (metaAntes == null || t > metaAntes)) {
          setEstado({ tipo: 'listo', texto: 'Datos nuevos publicados.' })
          return
        }
        setEstado({ tipo: 'publicando', texto: `Publicando en la web… ${mmss(Date.now() - finCorrida)}`, url: corrida.url })
        await dormir(CADA_MS, signal)
      }
      if (signal.aborted) return
      setEstado({
        tipo: 'sin-cambios',
        texto:
          'El pipeline terminó bien pero no hay datos nuevos para publicar (por ejemplo, mercado cerrado) o la publicación demora unos minutos más.',
        url: corrida.url,
      })
    } catch (err) {
      if (!signal.aborted) setEstado({ tipo: 'error', texto: err.message })
    }
  }

  const ocupado = ['cargando', 'corriendo', 'publicando'].includes(estado?.tipo)
  const color = estado?.tipo === 'error' ? 'text-terminal-down' : estado?.tipo === 'listo' ? 'text-terminal-up' : 'text-terminal-accent'
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onRefrescar}
        disabled={ocupado}
        className="whitespace-nowrap rounded border border-terminal-border bg-terminal-panel px-2.5 py-1.5 text-xs text-terminal-dim hover:border-terminal-accent hover:text-terminal-text disabled:cursor-not-allowed disabled:opacity-50"
        title="Dispara el pipeline (Actualizar datos) fuera del cron habitual y avisa cuando los datos nuevos están publicados"
      >
        {ocupado ? '⏳ Actualizando…' : '🔄 Actualizar ahora'}
      </button>
      {estado && estado.tipo !== 'cargando' && (
        <span role="status" className={`max-w-xs text-right text-[11px] leading-snug ${color}`}>
          {estado.texto}
          {estado.url && (
            <>
              {' '}
              <a href={estado.url} target="_blank" rel="noopener noreferrer" className="underline">
                ver corrida
              </a>
            </>
          )}
          {estado.tipo === 'listo' && (
            <>
              {' '}
              <button type="button" onClick={() => window.location.reload()} className="underline">
                Recargar
              </button>
            </>
          )}
        </span>
      )}
    </div>
  )
}
