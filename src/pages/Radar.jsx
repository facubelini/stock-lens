import {useMemo,useState} from 'react'
import {Link} from 'react-router-dom'
import {useJson} from '../lib/useJson'
import {buildRadar,modes,styles,setups} from '../lib/radar.mjs'
import './Radar.css'

const num=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('es-AR',{maximumFractionDigits:d}):'—'
const money=v=>num(v,v<5?4:2)
const pct=v=>Number.isFinite(v)?num(v)+'%':'—'
const details={
  trading:['Trading técnico','Swing trading · 5 a 20 ruedas','Solo cierres y volumen. Retroceso exige SMA50 sobre SMA100, cierre sobre SMA50 y en alza, distancia de −2% a +4% de SMA20, caída ≥3% desde el máximo de 126 ruedas y RSI simple de 14 entre 38 y 65. Ruptura exige esa tendencia, nuevo máximo de cierre de 20 ruedas y volumen ≥1,25×. Recuperación exige cruce alcista de SMA20 tras caer ≥15%, con volumen ≥1×. Corte de 70 con patrón activo.'],
  alpha:['Alpha Screener','Cinco estrategias · varias semanas a 18 meses','Combina fortaleza relativa, retroceso, resultados, consenso y EPS futuro, volumen, mercado y riesgo. Requiere ventas informadas, estrategia, al menos 5 puntos en resultados y 70 totales (75 si SPY está debajo de SMA100). La amplitud mide cuántos activos superan SMA50. La estimación de analistas no equivale a guidance oficial.'],
  multi:['Multibagger','Crecimiento empresarial · largo plazo','Exige ventas interanuales ≥20% y 65 puntos. Prioriza crecimiento, mejora de márgenes, caja, deuda, acciones emitidas, liderazgo y expectativas. Admite empresas con pérdidas. Un puntaje alto no pronostica que la acción vaya a multiplicarse.'],
}
function Stats({rows}){
  const sorted=Object.entries(rows||{}).sort((a,b)=>b[1].excess-a[1].excess)
  if(!sorted.length) return <p>Sin señales con este plazo cumplido. Elegí una ventana más larga que el horizonte en ruedas.</p>
  return <div className="rd-scroll"><table><thead><tr>{['Estrategia','Casos','Promedio','Mediana','Positivas','vs. SPY (pp)','Superó SPY','Peor cierre final','Caída media¹','Profit factor'].map(k=><th key={k}>{k}</th>)}</tr></thead>
    <tbody>{sorted.map(([name,r])=><tr key={name}><td>{name}</td><td>{r.n}{r.n<30?' ⚠':''}</td><td>{pct(r.avg)}</td><td>{pct(r.median)}</td><td>{pct(r.hits)}</td><td className={r.excess>0?'rd-up':'rd-down'}>{num(r.excess)}</td><td>{pct(r.beat)}</td><td>{pct(r.worst)}</td><td>{pct(r.adverse)}</td><td>{num(r.pf)}</td></tr>)}</tbody></table></div>
}
function Comparison({report}){
  const [period,setPeriod]=useState('90'), [h,setH]=useState(20)
  const old=useJson('backtest_senales.json').data
  const simple=useJson('backtest_screener.json').data
  const live=report?.live[period]
  const rows=(live||report?.history[period])?.[h]
  return <>
    <h1>Efectividad</h1>
    <p>Orden por exceso promedio frente a SPY. Cada fila representa un filtro, no una cartera. ⚠ Menos de 30 casos.</p>
    {report?<><div className="rd-bar">
      <select aria-label="Período" value={period} onChange={e=>setPeriod(e.target.value)}>
        {[30,90,180,365].map(n=><option key={n} value={n}>En vivo · {n} días</option>)}
        {['Completo','Inicial','Reciente'].map(k=><option key={k} value={k}>Simulación técnica · {k}</option>)}
      </select>
      <select aria-label="Horizonte" value={h} onChange={e=>setH(Number(e.target.value))}>{[5,10,20,60,120,252].map(n=><option key={n} value={n}>{n} ruedas</option>)}</select>
    </div>
    <p>{live?'Registro desde '+(report.since||'la próxima rueda completa')+' · '+report.sessions+' cierres registrados · corte '+report.date:'Histórico '+report.first+' a '+report.date+' · separación entre mitades '+report.mid+' · umbrales fijos'}</p>
    <Stats rows={rows}/>
    {live&&<p>Sin casos completos en esta ventana · {report.groups.filter(k=>!rows?.[k]).join(' · ')||'ninguno'}</p>}
    <details><summary>Cómo se mide</summary><p>Primera aparición de cada racha. En vivo se cuentan señales registradas dentro de la ventana, incluso si después desaparecieron. La primera observación puede coincidir con una señal anterior. Se usa apertura siguiente y cierre al plazo elegido, con SPY en las mismas fechas. Se excluyen series incompletas. ¹ Promedio de la peor caída desde la entrada según cierres. Profit factor divide ganancias acumuladas por pérdidas absolutas.</p>
    <p>La simulación reconstruye solo Trading con el universo actual, sujeto a sesgo de supervivencia. El registro en vivo usa los filtros de fábrica. Son retornos brutos en USD, sin costos ni efecto cambiario. Las señales se pueden superponer. No se ejecutan los niveles orientativos de entrada y salida.</p></details></>:<p>El ranking y la simulación técnica se habilitan al procesar el próximo lote de precios. Las señales nuevas necesitan completar su horizonte.</p>}
    <h2>Referencia histórica · pruebas anteriores</h2><p>20 ruedas · muestras distintas · no se incluyen en el ranking en vivo.</p>
    <div className="rd-scroll"><table><thead><tr><th>Filtro</th><th>Casos</th><th>Promedio</th><th>Positivas</th></tr></thead><tbody>
    {Object.entries({'WS2 ≥80':old?.stats.warren2_bucket?.['≥80'],'Warren ≥80':old?.stats.warren_bucket?.['≥80'],'Screener diario':simple?.stats.COMPRA}).map(([k,v])=>v?.[20]&&<tr key={k}><td>{k}</td><td>{v[20].n}</td><td>{pct(v[20].retorno_prom)}</td><td>{pct(v[20].hit_rate)}</td></tr>)}</tbody></table></div>
  </>
}
function Card({r,trade,report}){
  const {t}=r
  return <details className="rd-card">
    <summary><span className="rd-id"><b>{r.ticker}</b><small>{r.name}</small></span>
      <span><b className={r.active?'rd-up':''}>{r.score}/100</b><small>{r.active?'Cumple':'En estudio'}</small></span>
      <span>{r.label}<small>USD {money(t.price)} · RSI {num(t.rsi,1)} · Vol. {num(t.volume)}×</small></span>
      {trade?<span className="rd-levels">{['Entrada','Stop','Objetivo'].map((k,i)=><span key={k}><small>{k}</small>{r.active?money([t.entry,t.stop,t.target][i]):'—'}</span>)}</span>:<span>RS {num(r.metrics['Fuerza relativa'])}<small>Ventas {pct(r.metrics['Ventas interanuales %'])}</small></span>}
      <span className="rd-more">Ver detalle ▾</span></summary>
    <div className="rd-inside"><div>{r.parts.map(([k,v,max])=><div key={k} className="rd-factor"><span>{k}</span><progress max={max} value={v}/><b>{v}/{max}</b></div>)}</div>
      <div>{Object.entries(r.metrics||{'SMA20':t.fast,'SMA50':t.mid,'SMA100':t.slow,'Máximo previo 20':t.high,'Desde máximo 126 (%)':t.draw,'Variación 63 ruedas (%)':t.momentum}).map(([k,v])=><div className="rd-pair" key={k}><span>{k}</span><b>{num(v,3)}</b></div>)}</div>
    </div>
    {trade&&r.active&&<><p>Riesgo teórico por unidad USD {money(t.risk)} · {pct(100*t.risk/t.entry)} · beneficio/riesgo 2 a 1. Si abre por encima del gatillo, recalculá antes de operar.</p>
      {report?.history.Completo[20]?.[r.label]&&<><p>Mismo patrón · 20 ruedas · apertura siguiente a cierre, sin stop ni objetivo</p><Stats rows={{[r.label]:report.history.Completo[20][r.label]}}/></>}</>}
    <Link to={'/ticker/'+encodeURIComponent(r.ticker)}>Analizar {r.ticker} →</Link>
  </details>
}
function Board({mode,report}){
  const [q,setQ]=useState(''),[kind,setKind]=useState(''),[all,setAll]=useState(false),[min,setMin]=useState(0),[only,setOnly]=useState(false)
  const trade=mode==='trading'
  const a=useJson('listado.json'),b=useJson('medias.json'),c=useJson('fundamentales.json'),d=useJson(trade?null:'warren_score.json')
  const stamp=a.data?.acciones?.find(r=>r.ticker==='SPY')?.vol_fecha
  const stale=report&&report.date!==stamp
  const model=useMemo(()=>buildRadar({inputs:stale?null:report?.inputs,listado:a.data,medias:b.data,fundamentales:c.data,warren_score:d.data}),[stale,report,a.data,b.data,c.data,d.data])
  const [title,sub,help]=details[mode]
  const list=model[mode]
  const rows=list.filter(r=>(all||r.active)&&r.score>=min&&(!only||r.cedear)&&(!kind||r.tags?.includes(kind)||r.label===kind)&&(r.ticker+' '+r.name).toLowerCase().includes(q.trim().toLowerCase())).sort((x,y)=>y.score-x.score||x.ticker.localeCompare(y.ticker))
  if([a,b,c,d].some(x=>x.cargando)) return <p>Calculando filtros…</p>
  if([a,b,c,d].some(x=>x.error)) return <p>No se pudo leer la base. Actualizá los datos.</p>
  if(stale) return <p>El informe de Radar y el listado corresponden a cierres diferentes. Actualizá la página después de la próxima sincronización.</p>
  return <>
    <h1>{title}</h1><p>{sub} · {model.date||'Sin fecha'} · subyacentes en USD {mode==='alpha'&&(' · '+model.regime+' · amplitud '+pct(100*model.breadth))}</p>
    <details><summary>Cómo funciona y qué significa el puntaje</summary><p>{help}</p>
      {trade?<p>Se usan cierres ajustados redondeados. Volumen de la última rueda cerrada frente a las 20 previas. Entrada de referencia para la próxima rueda = cierre + 0,15 veces el cambio absoluto medio de 14 ruedas. Riesgo = el mayor entre dos cambios medios y 1,2% del cierre. Stop una unidad de riesgo abajo, objetivo dos arriba. No incluye deslizamiento, gaps ni comisiones.</p>:<p>Las comparaciones previas usan el último valor distinto registrado, no necesariamente el trimestre anterior. Datos ausentes no suman puntos. Las estimaciones de EPS pueden cambiar por el avance del calendario fiscal. RS expresa fuerza relativa dentro del universo.</p>}
      {mode==='alpha'&&<p>Smart Pullback busca líderes en retroceso. Early Momentum exige proximidad al máximo y volumen. Deep Reversal busca recuperación tras caer al menos 20%. Fundamental Acceleration pide crecimiento acelerado con mejora de margen o beneficios. Explosive Growth pide ventas +25%, fuerza relativa ≥70 y retorno trimestral positivo.</p>}
      <p>El score suma puntos de reglas, no mide la probabilidad de ganar. Abrí cada fila para ver el desglose.</p>
    </details>
    {trade?<p>Datos diarios, sin cotización en tiempo real. Niveles en USD del subyacente, no en pesos del CEDEAR.</p>:!list.some(r=>Number.isFinite(r.metrics['Ventas interanuales %']))&&<p>Ventas y revisiones pendientes de la próxima actualización de fundamentales. Cobertura parcial.</p>}
    <div className="rd-bar"><input aria-label="Buscar ticker" value={q} onChange={e=>setQ(e.target.value)} placeholder="Ticker o empresa"/>
      <select aria-label="Estrategia" value={kind} onChange={e=>setKind(e.target.value)}><option value="">Todas las estrategias</option>{(trade?setups:mode==='alpha'?styles:['Rentable','Emergente','Sin EPS']).map(x=><option key={x}>{x}</option>)}</select>
      <select aria-label="Puntaje mínimo" value={min} onChange={e=>setMin(Number(e.target.value))}>{[0,60,70,80,90].map(n=><option key={n} value={n}>Score ≥ {n}</option>)}</select>
      <label><input type="checkbox" checked={only} onChange={e=>setOnly(e.target.checked)}/> Con CEDEAR</label>
      <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> Incluir descartados</label>
    </div>
    <p>{rows.length} resultados · {list.length} evaluados</p>
    {!rows.length&&<p>Sin coincidencias. Podés incluir descartados para investigar qué condiciones faltan.</p>}
    {rows.map(r=><Card key={r.ticker} r={r} trade={trade} report={report}/>)}
  </>
}
export default function Radar({mode}){
  const report=useJson('radar.json')
  return <section className="rd"><nav>{Object.entries(modes).map(([key,title])=><Link aria-current={key===mode?'page':undefined} key={key} to={'/radar/'+key}>{title}</Link>)}</nav>
    {mode==='ranking'&&report.error&&report.status!==404&&<p>El informe de efectividad no pudo cargarse. Actualizá la página.</p>}
    {mode==='ranking'?<Comparison report={report.data}/>:<Board key={mode} mode={mode} report={report.data}/>}
  </section>
}
