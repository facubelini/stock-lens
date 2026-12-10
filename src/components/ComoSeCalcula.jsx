// Bloque desplegable "¿Cómo se calcula?": cada número de la app tiene que
// poder mostrar su fórmula y su criterio, no solo el resultado. Mismo estilo
// que los <details> de Glosario/Backtest.
export default function ComoSeCalcula({ titulo = '¿Cómo se calcula?', children, className = 'mb-4', compacto = false }) {
  // compacto: un botón chico "ⓘ" que abre la explicación como panel flotante,
  // para no ocupar la primera pantalla con acordeones.
  if (compacto) {
    return (
      <details className={`${className} group relative inline-block`}>
        <summary
          title={titulo}
          className="cursor-pointer select-none list-none rounded border border-terminal-border px-2 py-0.5 text-[11px] text-terminal-dim hover:border-terminal-accent hover:text-terminal-text"
        >
          ⓘ {titulo}
        </summary>
        <div className="absolute left-0 top-full z-30 mt-1 flex w-[min(560px,90vw)] flex-col gap-1.5 rounded-lg border border-terminal-border bg-terminal-panel px-3 py-2.5 text-[11px] leading-relaxed text-terminal-dim shadow-xl">
          {children}
        </div>
      </details>
    )
  }
  return (
    <details className={`${className} rounded-lg border border-terminal-border bg-terminal-panel`}>
      <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold text-terminal-text hover:text-terminal-accent">
        🧮 {titulo}
      </summary>
      <div className="flex flex-col gap-1.5 border-t border-terminal-border px-3 py-2.5 text-[11px] leading-relaxed text-terminal-dim">
        {children}
      </div>
    </details>
  )
}

// Fórmula en monoespaciado resaltado.
export function Formula({ children }) {
  return <code className="rounded bg-terminal-bg px-1 py-0.5 text-terminal-text">{children}</code>
}
