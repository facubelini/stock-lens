import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, Link } from 'react-router-dom'
import Header from './components/Header'
import WatchlistBar from './components/WatchlistBar'
import ComandoPaleta from './components/ComandoPaleta'
import BannerDatosDesactualizados from './components/BannerDatosDesactualizados'
import { TablaSkeleton } from './components/Estados'

// Cada pestaña es un chunk aparte (React.lazy): el bundle inicial solo trae
// el shell (header, barra de lista, paleta) y la pagina que se abre; el
// resto se baja al navegar.
const Selector = lazy(() => import('./pages/Selector'))
const Quant = lazy(() => import('./pages/Quant'))
const Radar = lazy(() => import('./pages/Radar'))
const Listado = lazy(() => import('./pages/Listado'))
const Medias = lazy(() => import('./pages/Medias'))
const Fundamentales = lazy(() => import('./pages/Fundamentales'))
const Comparables = lazy(() => import('./pages/Comparables'))
const Oportunidades = lazy(() => import('./pages/Oportunidades'))
const Screener = lazy(() => import('./pages/Screener'))
const HistoricoFundamental = lazy(() => import('./pages/HistoricoFundamental'))
const CryptoScreener = lazy(() => import('./pages/CryptoScreener'))
const CryptoDetalle = lazy(() => import('./pages/CryptoDetalle'))
const AccionesTokenizadas = lazy(() => import('./pages/AccionesTokenizadas'))
const ScreenerCruces = lazy(() => import('./pages/ScreenerCruces'))
const FigurasChartistasCripto = lazy(() => import('./pages/FigurasChartistasCripto'))
const TopSenales = lazy(() => import('./pages/TopSenales'))
const Cartera = lazy(() => import('./pages/Cartera'))
const Macro = lazy(() => import('./pages/Macro'))
const Liquidez = lazy(() => import('./pages/Liquidez'))
const Noticias = lazy(() => import('./pages/Noticias'))
const Rotacion = lazy(() => import('./pages/Rotacion'))
const Herramientas = lazy(() => import('./pages/Herramientas'))
const SuperScreener = lazy(() => import('./pages/SuperScreener'))
const Comparar = lazy(() => import('./pages/Comparar'))
const Screeners = lazy(() => import('./pages/Screeners'))
const PrePostMarket = lazy(() => import('./pages/PrePostMarket'))
const Scanner = lazy(() => import('./pages/Scanner'))
const WarrenScore = lazy(() => import('./pages/WarrenScore'))
const WarrenScore2 = lazy(() => import('./pages/WarrenScore2'))
const Senales = lazy(() => import('./pages/Senales'))
const FigurasChartistas = lazy(() => import('./pages/FigurasChartistas'))
const Candidatos = lazy(() => import('./pages/Candidatos'))
const TickerDetalle = lazy(() => import('./pages/TickerDetalle'))

function CargandoPagina() {
  return (
    <div role="status" aria-label="Cargando pestaña">
      <div className="skeleton mb-4 h-6 w-48" />
      <TablaSkeleton columnas={5} filas={8} />
    </div>
  )
}

function NoEncontrada() {
  return (
    <div className="rounded-lg border border-terminal-border bg-terminal-panel p-8 text-center">
      <p className="mb-1 text-lg font-semibold text-terminal-text">Página no encontrada</p>
      <p className="mb-4 text-sm text-terminal-dim">La dirección no corresponde a ninguna pestaña de Stock Lens.</p>
      <Link to="/" className="rounded bg-terminal-accent px-3 py-1.5 text-sm font-semibold text-black hover:opacity-90">
        Ir al Listado
      </Link>
    </div>
  )
}

export default function App() {
  return (
    <div className="flex min-h-full flex-col">
      <ComandoPaleta />
      <Header />
      <BannerDatosDesactualizados />
      <WatchlistBar />
      <main className="w-full flex-1 px-4 py-5">
        <Suspense fallback={<CargandoPagina />}>
          <Routes>
            <Route path="/radar/selector" element={<Selector />} />
            <Route path="/radar/quant" element={<Quant />} />
            <Route path="/radar/alpha" element={<Radar mode="alpha" />} />
            <Route path="/radar/trading" element={<Radar mode="trading" />} />
            <Route path="/radar/multi" element={<Radar mode="multi" />} />
            <Route path="/radar/ranking" element={<Radar mode="ranking" />} />
            <Route path="/" element={<Listado />} />
            <Route path="/medias" element={<Medias />} />
            <Route path="/fundamentales" element={<Fundamentales />} />
            <Route path="/comparables" element={<Comparables />} />
            <Route path="/oportunidades" element={<Oportunidades />} />
            <Route path="/cartera" element={<Cartera />} />
            <Route path="/macro" element={<Macro />} />
            <Route path="/liquidez" element={<Liquidez />} />
            <Route path="/noticias" element={<Noticias />} />
            <Route path="/rotacion" element={<Rotacion />} />
            <Route path="/herramientas" element={<Herramientas />} />
            <Route path="/super-screener" element={<SuperScreener />} />
            <Route path="/comparar" element={<Comparar />} />
            <Route path="/screeners" element={<Screeners />} />
            <Route path="/pre-post" element={<PrePostMarket />} />
            <Route path="/scanner" element={<Scanner />} />
            <Route path="/warren-score" element={<WarrenScore />} />
            <Route path="/warren-score-2" element={<WarrenScore2 />} />
            <Route path="/senales" element={<Senales />} />
            <Route path="/figuras-chartistas" element={<FigurasChartistas />} />
            <Route path="/candidatos" element={<Candidatos />} />
            <Route path="/screener" element={<Screener />} />
            <Route path="/historico" element={<HistoricoFundamental />} />
            <Route path="/cripto" element={<CryptoScreener />} />
            <Route path="/cripto/:symbol" element={<CryptoDetalle />} />
            <Route path="/cruces" element={<ScreenerCruces />} />
            <Route path="/cripto-figuras" element={<FigurasChartistasCripto />} />
            <Route path="/tokenizadas" element={<AccionesTokenizadas />} />
            <Route path="/tokenizadas/:symbol" element={<CryptoDetalle />} />
            <Route path="/top" element={<TopSenales />} />
            <Route path="/ticker/:ticker" element={<TickerDetalle />} />
            <Route path="*" element={<NoEncontrada />} />
          </Routes>
        </Suspense>
      </main>
      <footer className="border-t border-terminal-border px-4 py-3 text-center text-[11px] text-terminal-dim">
        Stock Lens · datos vía yfinance, sólo con fines informativos. No constituye recomendación
        de inversión.
      </footer>
    </div>
  )
}
