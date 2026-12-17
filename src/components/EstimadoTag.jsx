import { explicarObjetivoEstimado } from '../lib/objetivoEstimado'

// Marca un valor de precio objetivo como estimado (no es consenso de
// analistas sobre ese activo): "≈" delante, subrayado punteado y, al pasar el
// mouse, de dónde sale la cuenta.
export default function EstimadoTag({ it, children }) {
  return (
    <span title={explicarObjetivoEstimado(it)} className="cursor-help underline decoration-dotted underline-offset-2">
      <span className="text-terminal-dim">≈</span>
      {children}
    </span>
  )
}
