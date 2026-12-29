import {useState} from 'react'
import {Link} from 'react-router-dom'
import {cargarJson,refrescarDatos} from '../lib/useJson'
import {defaults,presets,runSelector} from '../lib/selector.mjs'
import './Quant.css'
import './Selector.css'

const fmt=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('es-AR',{maximumFractionDigits:d}):'N/D'
const stateClass=s=>s==='pasa'?'q-positive':s==='no pasa'?'q-negative':s==='pendiente'?'si-warn':'si-muted'
const badge=s=>({'pasa':'✓ Pasa','no pasa':'✕ No pasa','pendiente':'? Sin verificar','no aplica':'— No aplica'})[s]
const files={listado:'listado.json',fundamentales:'fundamentales.json',medias:'medias.json',radar:'radar.json',quant:'quant.json',warren_score:'warren_score.json',macro:'mercado_macro.json'}
function local(v){return v==null?'N/D':fmt(v)}
function Asset({r,riskBudget}){
  return <details className="si-asset">
    <summary><span><strong>{r.ticker}</strong>{r.cedear&&r.ticker!==r.cedear?' · '+r.cedear+' AR':''}<small>{r.name} · {r.sector}</small></span>
      <span className={r.passed?'q-positive':r.failed?'q-negative':'si-warn'}>{r.passed?'✓ Cumple filtros automáticos':r.failed?'No cumple':'Datos pendientes'}<small>{r.blockers} filtro(s) pendiente(s) o fallido(s)</small><small>Quant {fmt(r.quant,1)} · Téc. {fmt(r.trading,0)} / Doti {fmt(r.doti,0)}</small></span>
      <span><b>B/R {fmt(r.plan?.rr,2)}</b><small>USD {fmt(r.plan?.entry)} entrada</small></span></summary>
    <div className="si-detail"><div className="q-title"><h3>{r.ticker} · {r.type}</h3><Link to={'/ticker/'+encodeURIComponent(r.ticker)}>Ver ficha y gráfico →</Link></div>
      <ol className="si-steps">{r.stages.map((s,i)=><li key={s.name}><div><b>{i+1}. {s.name}</b><span className={stateClass(s.state)}>{badge(s.state)}</span></div><p>{s.reason}</p></li>)}</ol>
      {r.plan&&<div className="si-levels">{[['Cierre USD',r.plan.close],['Entrada USD',r.plan.entry],['Soporte USD',r.plan.support],['Invalidación USD',r.plan.stop],['Objetivo USD',r.plan.target],['Riesgo %',r.plan.riskPct]].map(([k,v])=><div key={k}><small>{k}</small><b>{fmt(v)}</b></div>)}</div>}
      {r.plan?.structure&&<details><summary>Estructura chartista cuantitativa (orientativa)</summary>
        <p>Canal lineal de 60 cierres, bandas ±2 desvíos: inferior {fmt(r.plan.structure.channel.lower)} · centro {fmt(r.plan.structure.channel.center)} · superior {fmt(r.plan.structure.channel.upper)} USD. Pendiente diaria {fmt(r.plan.structure.channel.slopePct,3)}%.</p>
        <p>Fibonacci del rango de 126 cierres, {fmt(r.plan.structure.range.low)}–{fmt(r.plan.structure.range.high)} USD (no swing OHLC identificado): {r.plan.structure.levels.map(v=>fmt(v.level,1)+'%: '+fmt(v.price)).join(' · ')}.</p>
      </details>}
      {r.plan&&<p>{r.plan.basis} El riesgo real puede superar el nivel de invalidación por gaps, costos y cambios de divisa.</p>}
      {r.type==='Acción/ADR'&&<><h3>Perspectivas y eventos (consenso, no guidance)</h3><p>EPS futuro estimado {fmt(r.outlook.epsForward)} · revisión {fmt(r.outlook.revision)}% · upside de consenso {fmt(r.outlook.upside)}% ({fmt(r.outlook.analysts,0)} analistas) · próximo balance {r.earnings||'N/D'} · dato de {r.outlook.sourceDate?.slice(0,10)||'N/D'}.</p></>}
      <h3>CEDEAR local (último dato disponible)</h3><p>Ratio {local(r.local.ratio)} · Precio ARS {local(r.local.price)} · Volumen {local(r.local.volume)} · CCL implícito {local(r.local.ccl)} · Fuente {r.local.source||'N/D'}.</p>
      {riskBudget>0&&r.plan&&r.plan.entry>r.plan.stop&&<p>Con US$ {fmt(riskBudget)} de pérdida máxima teórica: {r.local.ratio>0?Math.floor(riskBudget*r.local.ratio/(r.plan.entry-r.plan.stop))+' CEDEARs teóricos (confirmar ratio)':'equivalente a '+fmt(riskBudget/(r.plan.entry-r.plan.stop),3)+' acciones; falta ratio local'}. No incluye comisiones, spread, gaps ni CCL. Verificá capital disponible y liquidez.</p>}
      <h3>Antes de operar: verificaciones pendientes</h3><ul>{r.notes.map(n=><li key={n}>{n}</li>)}</ul>
      </div>
  </details>
}
export default function Selector(){
  const [options,setOptions]=useState(defaults),[running,setRunning]=useState(false),[report,setReport]=useState(null),[error,setError]=useState(''),[filter,setFilter]=useState('passed'),[search,setSearch]=useState(''),[limit,setLimit]=useState(50),[riskBudget,setRiskBudget]=useState('')
  const change=(k,v)=>{setOptions(o=>({...o,[k]:v}));setReport(null);setError('')}
  const run=async()=>{
    if(running)return
    setRunning(true);setError('');setReport(null);setFilter('passed');setSearch('');setLimit(50)
    try{
      await refrescarDatos()
      const data=Object.fromEntries(await Promise.all(Object.entries(files).map(async([k,v])=>{
        try{return [k,await cargarJson(v)]}catch(e){if(k==='macro'||k==='warren_score')return [k,null];throw e}
      })))
      const next=runSelector(data,options)
      setReport(next);if(!next.passed)setFilter('near')
    }catch(e){setError(e.message||'No se pudo ejecutar el selector. Probá nuevamente.')}
    finally{setRunning(false)}
  }
  const rows=(report?.rows||[]).filter(r=>{
    const match=[r.name,r.ticker,r.cedear,r.sector].join(' ').toUpperCase().includes(search.trim().toUpperCase())
    return match&&(filter==='all'||filter==='near'&&!r.passed||filter==='passed'&&r.passed||filter==='failed'&&r.failed||filter==='pending'&&!r.failed&&r.pending)
  }).sort((a,b)=>filter==='near'?a.blockers-b.blockers:0)
  const shown=filter==='near'?rows.slice(0,20):rows
  return <div className="quant si">
    <div className="q-title"><div><div className="q-kicker">RADAR · RUTA DE DECISIÓN</div><h1>Selector integral</h1>
      <p>Un solo botón, un recorrido auditable desde la selección hasta el momento de entrada. Sin órdenes ni predicciones garantizadas.</p></div><button className="si-play" type="button" disabled={running} onClick={run}>{running?'⏳ Ejecutando…':'▶ Ejecutar análisis'}</button></div>
    <section className="q-panel" aria-label="Configuración del selector">
      <h2>1. Elegí tu objetivo</h2><div className="q-tabs">{Object.entries(presets).map(([k,name])=><button type="button" key={k} aria-pressed={options.mode===k} disabled={running} onClick={()=>change('mode',k)}>{name}</button>)}</div>
      <p>{options.mode==='investment'?'Quant y fundamentales obligatorios; Trading + Doti confirman la entrada.':options.mode==='swing'?'Confluencia técnica obligatoria; Quant y fundamentales se muestran como contexto, no bloquean (salvo balance próximo).':'Ranking Quant de ETF independiente; sin ratios de empresas. Verificá composición y apalancamiento.'}</p>
      <details><summary>Ajustar exigencia (no se optimiza automáticamente)</summary><div className="si-config">
        {options.mode!=='swing'&&<label>Quant mínimo <select disabled={running} value={options.minQuant} onChange={e=>change('minQuant',+e.target.value)}>{[80,85,90,95].map(n=><option key={n}>{n}</option>)}</select></label>}
        <label>Trading mínimo <select disabled={running} value={options.minTrading} onChange={e=>change('minTrading',+e.target.value)}>{[70,80,90].map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Doti mínimo <select disabled={running} value={options.minDoti} onChange={e=>change('minDoti',+e.target.value)}>{[80,90,100].map(n=><option key={n}>{n}</option>)}</select></label>
        <label>Beneficio/riesgo mínimo <select disabled={running} value={options.minRR} onChange={e=>change('minRR',+e.target.value)}>{[1.5,2,2.5,3].map(n=><option key={n}>{n}</option>)}</select></label>
        <button disabled={running} type="button" onClick={()=>{setOptions(defaults);setReport(null);setError('')}}>Restablecer criterios</button></div></details>
      <details><summary>Cómo decide y qué no puede automatizar</summary><ol className="si-method">
        <li>Datos de un cierre estadounidense común y régimen de SPY. Mercado defensivo sube los mínimos a Quant 90, Trading 80 y Doti 90. VIX y macro se muestran con su propia fecha, no sustituyen el régimen del cierre.</li>
        <li>Inversión/ETF: señal Candidato Quant (percentil mínimo, cobertura ≥85%, momentum ≥60 y exceso vs SPY de 6 meses positivo). Swing no lo exige.</li>
        <li>Empresas: valoración ≥50, calidad ≥60, crecimiento ≥50 en factores Quant; earnings yield, FCF yield (book yield si financiera), ingresos/EPS y margen positivos. Deuda neta/patrimonio (ROE si financiera) percentil favorable ≥35. Si se conoce dilución &gt;2% entre registros o balance dentro de cinco días, se frena. Falta de un dato obligatorio no se toma como aprobado. No se inventa guidance. ETF requiere revisión de características aparte.</li>
        <li>Confluencia de los motores existentes, con score mínimo y patrón/condiciones obligatorios de ambos modelos al mismo cierre.</li>
        <li>Confirmación automática aproximada: SMA50 sobre SMA100 y cierre por encima de SMA50 y EMA200, OBV positivo y volumen ≥0,75×. Incluye un canal de regresión y Fibonacci orientativos sobre cierres diarios, no análisis visual de swings OHLC ni velas semanales.</li>
        <li>Beneficio/riesgo usando soporte real aproximado de pivotes recientes y mínimo de 20 ruedas, buffer bajo soporte y primera resistencia anterior verificable. No se acepta un objetivo inventado de 2R; si no hay resistencia medible se deja pendiente. Niveles orientativos en USD.</li>
      </ol><p className="q-warning">El botón recalcula con los datos publicados disponibles, no descarga cotizaciones en tiempo real ni lee noticias o balances externos en vivo. No evalúa el spread actual, el perfil personal, posiciones ni riesgo de cartera. Los modelos y umbrales son experimentales; este filtro compuesto aún no tiene backtest propio. Ninguna señal autoriza una operación automática.</p></details>
    </section>
    {running&&<p role="status" className="q-panel">Cargando fuentes y ejecutando seis etapas del filtro…</p>}
    {error&&<p role="alert" className="q-panel q-warning">{error} No se emitieron candidatos; actualizá los datos e intentá nuevamente.</p>}
    {!report&&!running&&!error&&<section className="q-panel si-empty"><h2>Listo para analizar</h2><p>Presioná Ejecutar análisis. Vas a obtener el listado de activos que pasan las verificaciones disponibles y el motivo de cada descarte.</p></section>}
    {report&&<>
      <section className="q-panel" aria-label="Resultado del análisis">
        <div className="q-title"><div><h2>2. Resultado del filtro</h2><p>{presets[report.thresholds.mode]} · Cierre técnico {report.date} · corte Quant {report.quantDate} · {report.regime}</p></div><span className="si-muted">VIX {fmt(report.vix)} · Macro {fmt(report.macroScore,1)}/100 · {report.macro?.slice(0,10)||'N/D'}</span></div>
        <p>Universo oficial USA {report.universe} · {report.rows.length} activos en el modo elegido · {report.unclassified} sin clasificar, excluidos de los modos.</p>
        {(report.partial||!report.aligned||!report.quantAligned)&&<p className="q-warning">Últimos datos publicados: {report.partial?'el lote incluye velas parciales, se usan solamente las cerradas. ':''}{!report.aligned?'Los cierres técnicos no coinciden: no hay confirmaciones. ':''}{!report.quantAligned?'El corte Quant difiere del técnico; inversión/ETF quedan pendientes de sincronización. ':''}Verificá la fecha antes de operar.</p>}
        <div className="q-kpis"><div className="q-stat"><small>Evalúa en este modo</small><strong>{report.rows.length}</strong></div><div className="q-stat"><small>Cumplen filtros automáticos</small><strong className="q-positive">{report.passed}</strong></div><div className="q-stat"><small>Solo pendientes de datos</small><strong className="si-warn">{report.pending}</strong></div><div className="q-stat"><small>Al menos un descarte</small><strong>{report.rows.filter(r=>r.failed).length}</strong></div></div>
        <p>Umbrales aplicados: Quant {report.thresholds.minQuant} · Trading {report.thresholds.minTrading} · Doti {report.thresholds.minDoti} · B/R {report.thresholds.minRR}:1.</p>
        <h3>Embudo acumulativo</h3><div className="si-funnel">{report.funnel.map((s,i)=><div key={s.name}><span><b>{i+1}. {s.name}</b><small>{s.fail} no pasan · {s.missing} sin verificar en esta etapa</small></span><div className="q-track"><i style={{width:(s.pass/Math.max(1,report.rows.length)*100)+'%'}}/></div><strong>{s.pass}</strong></div>)}</div>
        <p className="q-warning">{report.passed?report.passed+' activos superan los filtros automáticos. Falta la revisión final de guidance/noticias, gráfico y CEDEAR local antes de comprar.':'Ningún activo pasó todos los filtros automáticos con estos datos. No se fuerza una compra; abrí los descartados para saber qué falta.'}</p>
      </section>
      <section className="q-panel"><h2>3. Activos y motivos</h2><div className="q-filters">
        <select aria-label="Estado del filtro" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(50)}}><option value="passed">Cumplen filtros automáticos</option><option value="near">Seguimiento (20 más cercanos)</option><option value="pending">Pendientes de datos</option><option value="failed">Descartados</option><option value="all">Todos los activos</option></select>
        <input aria-label="Buscar en el selector" placeholder="Ticker, empresa o sector" value={search} onChange={e=>{setSearch(e.target.value);setLimit(50)}}/>
        <label>Riesgo máximo por operación (USD, opcional) <input type="number" min="0" aria-label="Riesgo máximo USD" placeholder="Ej. 50" value={riskBudget} onChange={e=>setRiskBudget(e.target.value)}/></label></div><p>{filter==='near'?'Solo seguimiento, no compra · orden por pocos filtros incumplidos · ':''}{shown.length} resultado(s) · {report.thresholds.mode==='swing'?'orden por menor score técnico entre Trading y Doti':'orden por Quant'}.</p>
        {shown.slice(0,limit).map(r=><Asset key={r.ticker} r={r} riskBudget={Number(riskBudget)}/>)}{!shown.length&&<p>Sin resultados en esta vista.</p>}
        {shown.length>limit&&<button className="si-more" type="button" onClick={()=>setLimit(n=>n+50)}>Mostrar 50 más ({limit} de {shown.length})</button>}
      </section></>}
  </div>
}
