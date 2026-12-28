import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useJson } from '../lib/useJson'
import './Quant.css'

const fmt = (x, digits = 2) => Number.isFinite(x) ? x.toLocaleString('es-AR', {maximumFractionDigits:digits}) : 'N/D'
const pct = x => Number.isFinite(x) ? fmt(x)+'%' : 'N/D'
const color = v => v >= 65 ? 'q-positive' : v < 35 ? 'q-negative' : ''
const factors = ['Momentum','Valoración','Calidad','Crecimiento','Riesgo','Estadística']
const types = ['Acción/ADR','ETF/vehículo','Sin clasificar']
const signals = ['Candidato','Vigilar','Neutral','Riesgo / revisar','Datos insuficientes']

function Stat({label,value,sub}) {
  return <div className="q-stat"><small>{label}</small><strong>{value}</strong>{sub&&<span>{sub}</span>}</div>
}

function Curve({periods}) {
  if (!periods?.length) return null
  const ordered=[{equity:1,benchmark:1},...periods], values=ordered.flatMap(p=>[p.equity,p.benchmark])
  const lo=Math.min(1,...values)*.95,hi=Math.max(1,...values)*1.05
  const x=i=>50+i*670/Math.max(1,ordered.length-1)
  const y=v=>175-(v-lo)*145/(hi-lo)
  const line=k=>ordered.map((p,i)=>x(i)+','+y(p[k])).join(' ')
  return <figure className="q-chart">
    <svg viewBox="0 0 760 210" role="img" aria-label="Evolución de la cartera Quant y SPY, base 100">
      {[0,.25,.5,.75,1].map(p=>{const v=lo+(hi-lo)*p; return <g key={p}>
        <line x1="50" x2="720" y1={y(v)} y2={y(v)} stroke="currentColor" opacity=".16"/>
        <text x="43" y={y(v)+4} textAnchor="end" fill="currentColor" fontSize="11">{Math.round(v*100)}</text>
      </g>})}
      <polyline fill="none" stroke="#22d3a2" strokeWidth="2.6" points={line('equity')}/>
      <polyline fill="none" stroke="#60a5fa" strokeWidth="2.2" points={line('benchmark')}/>
      <text x="50" y="199" fill="currentColor" fontSize="11">{periods[0].entry}</text>
      <text x="720" y="199" textAnchor="end" fill="currentColor" fontSize="11">{periods.at(-1).exit}</text>
    </svg>
    <figcaption><span className="q-positive">● Quant (neto)</span> <span className="q-benchmark">● SPY</span> · USD ajustado · base 100</figcaption>
  </figure>
}

function Backtest({bt}) {
  const [segment,setSegment]=useState('complete')
  const s=bt?.[segment],ps=bt?.periods||[]
  const shown=segment==='early'?ps.slice(0,Math.floor(ps.length/2)):segment==='late'?ps.slice(Math.floor(ps.length/2)):ps
  let q=1,b=1
  const curve=shown.map(r=>({...r,equity:(q*=1+r.return/100),benchmark:(b*=1+r.spy/100)}))
  return <section className="q-panel" aria-label="Backtest histórico">
    <div className="q-title"><div><h2>Prueba histórica de cartera</h2><p>Simulación exploratoria mensual · acciones/ADRs, máximo {bt?.top??10}</p></div>
      <select aria-label="Tramo de backtest" value={segment} onChange={e=>setSegment(e.target.value)}>
        <option value="complete">Completo</option><option value="early">Primera mitad</option><option value="late">Segunda mitad</option>
      </select>
    </div>
    {s?<><p>{s.first} a {s.last} · {s.n} meses · invertido en {s.active_months}</p>
      <div className="q-kpis">
        <Stat label="Retorno Quant neto" value={pct(s.return)} sub={'Anualizado '+pct(s.cagr)}/>
        <Stat label="SPY" value={pct(s.spy)} sub={'Anualizado '+pct(s.spy_cagr)}/>
        <Stat label="Exceso acumulado" value={fmt(s.excess)+' pp'} sub={s.beat_months+'/'+s.n+' meses superó SPY'}/>
        <Stat label="Máx. caída mensual" value={pct(s.drawdown)} sub={'SPY '+pct(s.spy_drawdown)}/>
      </div>
      <Curve periods={curve}/>
      <p className="q-warning"><strong>{s.excess>0?'Superó a SPY en esta muestra; no demuestra una ventaja futura.':'No superó a SPY en este tramo.'}</strong> La muestra reciente no es una validación independiente: los parámetros aún deben congelarse y probarse hacia adelante.</p>
      <details><summary>Operaciones, costos y limitaciones</summary>
        <p>Se calcula el score al cierre de cada mes, se seleccionan hasta diez candidatos con mayor ranking, y se simula la entrada al cierre del mes siguiente y salida un mes después. Este retraso explícito evita decidir y ejecutar al mismo cierre; no es una simulación de swing diario. Se rebalancea en pesos iguales, con efectivo si no hay candidatos. Costo de {fmt(bt.cost_per_side_pct)}% por compra y venta sobre capital rotado; SPY paga una entrada. Sin spread CEDEAR, CCL, impuestos ni impacto de mercado. Retornos ajustados por dividendos y splits. Si falta precio de entrada queda efectivo; si falta salida, pérdida total conservadora ({s.missing_exit} casos). El drawdown se mide a fin de mes, no capta caídas intrames.</p>
        <p>Usa la composición BYMA y clasificación sectorial de hoy, no el listado histórico; presenta sesgo de supervivencia y disponibilidad. Los archivos XBRL usan fechas de presentación con margen de 7 días, y los múltiplos provienen del histórico semanal. Se omiten ratios USD no verificables y datos vencidos. No hay datos históricos completos de revisiones de analistas: se muestran aparte y no suman al score. No optimiza pesos sobre resultados. Los tramos cronológicos son diagnósticos, no un holdout independiente.</p>
        <div className="q-scroll"><table><thead><tr>{['Señal','Entrada','Salida','Candidatos','Quant neto','SPY','Costos'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>
          {[...shown].reverse().map(r=><tr key={r.exit}><td>{r.signal}</td><td>{r.entry}</td><td>{r.exit}</td><td className="q-tickers">{r.picks.join(', ')||'Efectivo'}</td><td>{pct(r.return)}</td><td>{pct(r.spy)}</td><td>{pct(r.cost_pct)}</td></tr>)}
        </tbody></table></div>
      </details>
    </>:<p>Sin datos suficientes de meses ejecutados para este tramo.</p>}
  </section>
}

function Factor({factor,info}) {
  return <div className="q-factor"><div><span>{factor}</span><b className={Number.isFinite(info.score)?color(info.score):''}>{fmt(info.score,1)}</b></div>
    <div className="q-track"><i style={{width:(info.score??0)+'%'}}/></div>
    <small>{fmt(info.points)}/{info.available} pts válidos · peso {info.weight}</small>
  </div>
}

function Row({r}) {
  const [open,setOpen]=useState(false)
  const fs=Object.entries(r.factors)
  const ranked=fs.filter(([,f])=>Number.isFinite(f.score)).sort((a,b)=>b[1].score-a[1].score)
  const missing=r.metrics.filter(m=>!Number.isFinite(m.percentile))
  const why=ranked.slice(0,2).map(([name,v])=>name+' '+fmt(v.score,0)).join(' · ')
  const weak=ranked.at(-1)
  return <div className="q-row">
    <button className="q-row-summary" type="button" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>
      <span><b>{r.ticker}{r.cedear!==r.ticker?' · '+r.cedear+' AR':''}</b><small>{r.name}</small></span>
      <span><strong className={Number.isFinite(r.score)?color(r.score):''}>{fmt(r.score,1)}</strong><small>Rank /100 · {fmt(r.composite,1)} compuesto</small></span>
      <span><b className={r.signal==='Candidato'?'q-positive':r.signal==='Riesgo / revisar'?'q-negative':''}>{r.signal}</b><small>{pct(r.coverage)} cobertura</small></span>
      <span className="q-why"><small>{r.sector}</small>{why||'Datos faltantes'}</span>
      <span aria-hidden="true">{open?'▴':'▾'}</span>
    </button>
    {open&&<div className="q-detail">
      <div className="q-title"><div><h3>{r.ticker} · {r.sector}</h3><p>Precio subyacente: {Number.isFinite(r.context?.quote)?'US$ '+fmt(r.context.quote):'N/D'} · múltiplos de {r.value_date||'fecha no disponible'} · {r.stat_n} observaciones estadísticas comparables.</p></div><Link to={'/ticker/'+encodeURIComponent(r.ticker)}>Ver ficha completa →</Link></div>
      {ranked.length>0&&<p><b>A favor:</b> {why}. {weak&&<><b>Factor más débil:</b> {weak[0]} {fmt(weak[1].score,1)}.</>} {r.signal==='Candidato'?'Cumple ranking, cobertura y fortaleza relativa; evaluar entrada y riesgos.':r.signal==='Vigilar'?'No cumple todas las condiciones de candidato; esperar confirmación.':r.signal==='Riesgo / revisar'?'Ranking bajo respecto a sus pares; revisar antes de mantener o iniciar posición.':r.signal==='Datos insuficientes'?'No se puede emitir una señal fiable.':'Sin señal preferente.'}</p>}
      <div className="q-factors">{fs.map(([name,info])=><Factor key={name} factor={name} info={info}/>)}</div>
      <div className="q-scroll"><table><thead><tr>{['Métrica','Valor','Percentil favorable','Peso','Comparación'].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{r.metrics.map(m=><tr key={m.key}><td>{m.label}</td><td>{fmt(m.value)}</td><td className={Number.isFinite(m.percentile)?color(m.percentile):''}>{fmt(m.percentile,1)}</td><td>{m.weight}</td><td>{m.peer}</td></tr>)}</tbody>
      </table></div>
      {missing.length>0&&<p className="q-warning">Datos faltantes: {missing.map(m=>m.label).join('; ')}. No se convierten en ceros.</p>}
      {r.type==='Acción/ADR'&&<p><b>Contexto sin puntuación:</b> EPS futuro consenso {fmt(r.context?.eps_forward)} · revisión frente a lectura previa {pct(r.context?.revision_eps)} · deuda/patrimonio Yahoo {pct(r.context?.debt_equity)}. Son datos de {r.context?.source_date?.slice(0,10)||'fecha no disponible'}, no guidance oficial ni histórico de revisiones.</p>}
    </div>}
  </div>
}

function Method() {
  return <details className="q-panel"><summary>Cómo funciona Quant: pesos, filtros y sesgos</summary>
    <p>El compuesto pondera seis grupos. Los indicadores se convierten en percentiles favorables. Para valoración, calidad y crecimiento se compara industria (mín. 5), luego sector y luego tipo financiero/no financiero. En factores de mercado, se compara el mismo tipo de activo. La valoración propia se compara con hasta cinco años. Los datos faltantes no se imputan: se renormalizan los pesos válidos si la cobertura llega al 80% y cada grupo tiene al menos la mitad de su peso.</p>
    <ul>
      <li><b>25% Momentum:</b> exceso vs SPY en 3 y 6 meses, retorno 12–1 meses.</li>
      <li><b>20% Valoración:</b> earnings yield, FCF yield (book yield en financieros) e histórico propio.</li>
      <li><b>20% Calidad:</b> margen operativo y de caja, deuda neta aproximada/patrimonio (neto de prestatarios explícitos y caja SEC); en financieros, margen neto y ROE de balance.</li>
      <li><b>15% Crecimiento:</b> ventas, EPS TTM y aceleración de ventas. Las revisiones de consenso se muestran como contexto y no se reconstruyen con datos de hoy.</li>
      <li><b>10% Riesgo:</b> volatilidad, máximo drawdown y beta absoluta de 12 meses completos.</li>
      <li><b>10% Estadística:</b> frecuencia de superar SPY en el mes siguiente en regímenes similares de fortaleza relativa a tres meses, últimos 36 meses, mínimo ocho casos y suavizado hacia 50%. No es una probabilidad calibrada.</li>
    </ul>
    <p>El <b>Quant Score</b> es el percentil del compuesto entre activos evaluables del mismo tipo. 80 significa top 20%, no rendimiento esperado. Candidato: score ≥80, cobertura ≥85%, momentum ≥60 y exceso a seis meses positivo. Vigilar ≥65; &lt;35 riesgo/revisión, no venta automática. No existe una orden de compra o venta. El ritmo recomendado es revisión mensual; el último cierre actualiza el ranking orientativo entre rebalanceos.</p>
    <p>ETF/vehículos: ranking separado (momentum, riesgo, estadística; pesos relativos 25/10/10). No se les aplican deuda ni márgenes corporativos. El backtest de acciones no valida el modelo ETF. Universo oficial subyacentes USA del mapa Doti/BYMA, excluye otras plazas. Cotización USD ajustada para retornos; no equivale al CEDEAR en ARS. El histórico fundamental semanal SEC/Yahoo puede tener cobertura parcial o atrasos. No sustituye valoración de liquidez local, concentración y perfil de riesgo.</p>
  </details>
}

export default function Quant() {
  const {data,cargando,error}=useJson('quant.json')
  const [kind,setKind]=useState('Acción/ADR'), [q,setQ]=useState(''), [status,setStatus]=useState(''),
    [sector,setSector]=useState(''), [min,setMin]=useState(0), [sort,setSort]=useState('score')
  const rows=data?.rows||[]
  const universe=rows.filter(r=>r.type===kind)
  const sectors=[...new Set(universe.map(r=>r.sector))].sort()
  const filtered=useMemo(()=>rows.filter(r=>r.type===kind&&(!status||r.signal===status)&&
    (!sector||r.sector===sector)&&(!min||(r.score??-1)>=min)&&
    [r.ticker,r.name,r.cedear].join(' ').toUpperCase().includes(q.trim().toUpperCase()))
    .sort((a,b)=>(sort==='ticker'?a.ticker.localeCompare(b.ticker):
      (b[sort]??-1)-(a[sort]??-1)||a.ticker.localeCompare(b.ticker))),[rows,kind,q,status,sector,min,sort])
  const counts=kind=>rows.filter(r=>r.type===kind&&r.score!=null).length
  const top=universe.filter(r=>r.signal==='Candidato').slice(0,5)
  if(cargando)return <div className="q-panel" role="status">Cargando datos Quant…</div>
  if(error||!data)return <div><h1>Quant multifactor</h1><p role="alert">Aún no hay datos Quant publicados. El próximo despliegue los generará. {error}</p><Method/></div>
  return <div className="quant">
    <div className="q-title"><div><div className="q-kicker">RADAR · MODELO EXPERIMENTAL V{data.version}</div><h1>Quant multifactor</h1>
      <p>Ranking sistemático de subyacentes con CEDEAR · cierre {data.date} · {data.daily?'actualizado al último cierre verificable':'último mes cerrado disponible'}.</p>
      <p>Fuente del pipeline: {data.source_date?.slice(0,16).replace('T',' ')} · no es una cotización en tiempo real.</p></div></div>
    <div className="q-kpis">
      <Stat label="Universo BYMA/USA" value={data.universe} sub="Todos se muestran"/>
      <Stat label="Acciones evaluables" value={counts('Acción/ADR')+'/'+rows.filter(r=>r.type==='Acción/ADR').length} sub="Score con datos suficientes"/>
      <Stat label="ETF / vehículos evaluables" value={counts('ETF/vehículo')+'/'+rows.filter(r=>r.type==='ETF/vehículo').length} sub="Ranking independiente"/>
      <Stat label="Sin score" value={rows.filter(r=>r.score==null).length} sub="Faltantes explícitos"/>
    </div>
    <div className="q-weight-bar">{factors.map(k=><div key={k} style={{flex:data.weights[k]}}>{k}<b>{data.weights[k]}%</b></div>)}</div>
    <Method/>
    <div className="q-tabs">{types.map(t=><button type="button" key={t} aria-pressed={kind===t} onClick={()=>{setKind(t);setSector('');setStatus('');setMin(0)}}>{t} <b>{rows.filter(r=>r.type===t).length}</b></button>)}</div>
    <section className="q-panel">
      <h2>Candidatos priorizados · {top.length} de {universe.filter(r=>r.signal==='Candidato').length}</h2>
      <p>Primero por score Quant y filtros de calidad de datos; no son órdenes automáticas.</p>
      <div className="q-top">{top.map(r=>{const f=Object.entries(r.factors).filter(([,v])=>Number.isFinite(v.score)).sort((a,b)=>b[1].score-a[1].score)
        return <button key={r.ticker} type="button" onClick={()=>{setQ(r.ticker);setStatus('');setSector('');setMin(0);document.getElementById('quant-ranking')?.scrollIntoView({block:'start'})}}><strong>{r.ticker} <span className="q-positive">{fmt(r.score,1)}</span></strong><small>{f.slice(0,2).map(([k,v])=>k+' '+fmt(v.score,0)).join(' · ')}</small><small>Más débil: {f.at(-1)?.[0]} {fmt(f.at(-1)?.[1].score,0)}</small></button>})}
      </div>{!top.length&&<p>No hay candidatos que cumplan todos los filtros de este grupo.</p>}
    </section>
    <section id="quant-ranking" className="q-panel">
      <div className="q-title"><h2>Ranking completo · {kind}</h2><span>{filtered.length} de {universe.length}</span></div>
      <div className="q-filters">
        <input aria-label="Buscar en Quant" placeholder="Ticker, CEDEAR o empresa" value={q} onChange={e=>setQ(e.target.value)}/>
        <select aria-label="Señal Quant" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todas las señales</option>{signals.map(s=><option key={s}>{s}</option>)}</select>
        <select aria-label="Sector Quant" value={sector} onChange={e=>setSector(e.target.value)}><option value="">Todos los sectores</option>{sectors.map(s=><option key={s}>{s}</option>)}</select>
        <select aria-label="Score mínimo" value={min} onChange={e=>setMin(+e.target.value)}>{[0,65,80,90].map(n=><option value={n} key={n}>Score ≥ {n}</option>)}</select>
        <select aria-label="Orden Quant" value={sort} onChange={e=>setSort(e.target.value)}><option value="score">Ranking Quant</option><option value="composite">Puntaje compuesto</option><option value="coverage">Cobertura</option><option value="ticker">Ticker A–Z</option></select>
        <button type="button" onClick={()=>{setQ('');setStatus('');setSector('');setMin(0);setSort('score')}}>Restablecer</button>
      </div>
      <p>Abrí un activo para ver los seis factores, métricas, referencias y por qué cumple o no.</p>
      {filtered.map(r=><Row key={r.ticker} r={r}/>)}{!filtered.length&&<p>No hay coincidencias con el filtro.</p>}
    </section>
    <Backtest bt={data.backtest}/>
  </div>
}
