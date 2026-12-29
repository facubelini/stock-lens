// Filtros transparentes y reproducibles. No se ejecutan órdenes ni se optimizan
// umbrales sobre los resultados. Se reutilizan los motores Quant y Radar existentes.
import {buildRadar, compareSignals} from './radar.mjs'
const finite = Number.isFinite
const index = a => new Map((a||[]).map(r=>[r.ticker,r]))
const fmt=(v,n=1)=>finite(v)?v.toFixed(n):'N/D'
const result=(name,state,reason)=>({name,state,reason})
const test=(name,valid,pass,reason)=>result(name,!valid?'pendiente':pass?'pasa':'no pasa',reason)
const factor=(q,k)=>q?.factors?.[k]?.score
const metric=(q,k)=>q?.metrics?.find(m=>m.key===k)
export const presets={investment:'Inversión (semanas/meses)',swing:'Trading (5–20 ruedas)',etf:'ETF / vehículos'}
export const stageNames=['Datos y contexto','Quant','Fundamentales / estructura','Confluencia técnica','Gráfico y volumen','Beneficio/riesgo']
export const defaults={mode:'investment',minQuant:80,minDoti:80,minTrading:70,minRR:2}
const listDate=l=>l?.acciones?.find(x=>x.ticker==='SPY')?.vol_fecha
const field=(q,k)=>metric(q,k)?.value
const val=(q,k)=>metric(q,k)?.percentile
const describe=(k,v)=>k+' '+fmt(v)
function fundamental(q,source,part,cutDate){
  const a=factor(q,'Valoración'), b=factor(q,'Calidad'), c=factor(q,'Crecimiento')
  const e=field(q,'ey'), cash=field(q,q.financial?'by':'fy'), rev=field(q,'rev'), eps=field(q,'eps')
  const solv=val(q,q.financial?'roe':'debt')
  const margin=field(q,q.financial?'netm':'opm')
  const list=[['Valoración ≥50',a,50],['Calidad ≥60',b,60],['Crecimiento ≥50',c,50],['Earnings yield >0',e,0,true],[
    q.financial?'Book yield >0':'FCF yield >0',cash,0,true],['Ventas interanuales >0',rev,0,true],['EPS interanual >0',eps,0,true],
    ['Margen >0',margin,0,true], [q.financial?'ROE (percentil) ≥35':'Deuda neta/patrimonio (percentil) ≥35',solv,35]]
  const failed=list.filter(([,v,x,strict])=>finite(v)&&(strict?v<=x:v<x)), miss=list.filter(([,v])=>!finite(v))
  const dil=part?.shares>0&&part?.priorShares>0?(part.shares/part.priorShares-1)*100:null
  const earnings=source?.proximo_earnings?.fecha
  const diff=earnings&&cutDate?(Date.parse(earnings)-Date.parse(cutDate))/86400000:null
  const recent=finite(diff)&&diff>=0&&diff<=5
  const reason=list.map(([k,v])=>describe(k,v)).join(' · ') + ' · Dilución entre registros: '+(finite(dil)?fmt(dil)+'%':'N/D')+
    ' · Próximo balance: '+(earnings||'sin fecha')+(source?.proximo_earnings?.estimado?' (estimado)':'')
  if(failed.length||finite(dil)&&dil>2||recent)return result(stageNames[2],'no pasa',[
    ...failed.map(([k,v])=>k+' (actual '+fmt(v)+')'), ...(finite(dil)&&dil>2?['Dilución >2% entre registros']:[]), ...(recent?['Balance dentro de cinco días naturales']:[])].join('; ')+'. '+reason)
  if(miss.length||source?.stale)return result(stageNames[2],'pendiente','Faltan métricas indispensables o datos vigentes: '+miss.map(([k])=>k).join(', ')+'. '+reason)
  return result(stageNames[2],'pasa',reason+'. Guidance, dilución sin historial y balance sin fecha requieren revisión si no están disponibles.')
}
// Los niveles se basan en datos, no en un objetivo artificial de 2R.
// Pivotes de cierres anteriores + extremo de 20 ruedas en precio sin ajustar.
export function pricePlan(t,email,spark,partial) {
  if(!t||!email||!Array.isArray(spark)||!finite(t.price)||!finite(email.close)||t.price<=0||email.close<=0)return null
  const c=partial?spark.slice(0,-1):spark.slice()
  if(c.length<127||!c.every(v=>finite(v)&&v>0))return null
  const scale=email.close/t.price
  if(Math.abs(scale-1)>.05)return null // bases incompatibles, no traducir niveles
  const entry=t.entry*scale
  if(!finite(entry)||!finite(email.support)||email.support<=0||email.support>=entry)return null
  const buyBuffer=email.close*.002
  const highs=[],lows=[]
  for(let i=2;i<c.length-2;i++){
    const v=c[i]*scale
    if(c[i]>c[i-1]&&c[i]>c[i-2]&&c[i]>=c[i+1]&&c[i]>=c[i+2])highs.push(v)
    if(c[i]<c[i-1]&&c[i]<c[i-2]&&c[i]<=c[i+1]&&c[i]<=c[i+2]&&i>=c.length-30)lows.push(v)
  }
  // Soporte cercano confirmado; si no existe, mínimo de veinte ruedas.
  const support=Math.max(email.support,...lows.filter(v=>v<entry-buyBuffer))
  const stop=Math.min(support-buyBuffer,finite(t.stop)?t.stop*scale:Infinity)
  const resistance=[email.resistance,...highs].filter(v=>finite(v)&&v>entry+buyBuffer).sort((a,b)=>a-b)[0]
  const risk=entry-stop
  const rr=finite(resistance)&&risk>0?(resistance-entry)/risk:null
  const window=c.slice(-60).map(v=>v*scale), avg=window.reduce((a,b)=>a+b,0)/window.length, center=(window.length-1)/2
  const slope=window.reduce((n,v,i)=>n+(i-center)*(v-avg),0)/window.reduce((n,v,i)=>n+(i-center)**2,0)
  const line=avg+slope*center, deviation=Math.sqrt(window.reduce((n,v,i)=>n+(v-avg-slope*(i-center))**2,0)/window.length)
  const range=c.slice(-126).map(v=>v*scale), low=Math.min(...range), high=Math.max(...range)
  const structure={channel:{slopePct:slope/email.close*100,center:line,lower:line-2*deviation,upper:line+2*deviation},levels:[.236,.382,.5,.618,.786].map(v=>({level:v*100,price:high-(high-low)*v})),range:{low,high}}
  return {entry,support,stop,target:resistance??null,rr,riskPct:risk/entry*100,close:email.close,structure,
    basis:'Entrada Radar ajustada a USD Doti; soporte de pivotes recientes/mínimo 20; primera resistencia previa por máximos de cierre o máximo 20; margen de 0,2% bajo soporte y stop no más estrecho que el modelo Trading.'}
}
export function runSelector(d, options={}){
  const o={...defaults,...options}
  const report=d.radar, q=d.quant
  if(!Array.isArray(q?.rows)||!report?.latest||!report?.inputs||!Array.isArray(d.listado?.acciones)||!Array.isArray(d.fundamentales)||!Array.isArray(d.medias))throw new Error('No hay universo Quant, series Radar o fundamentales completos; no se emitieron resultados.')
  const model=buildRadar({...d,inputs:report.inputs})
  const aligned=!!model.date&&report.date===model.date&&listDate(d.listado)===report.date
  const quantAligned=q.date===report.date&&q.daily!==false
  const technical=index(compareSignals(model.trading,report.latest))
  const list=index(d.listado.acciones), funds=index(d.fundamentales), medias=index(d.medias)
  const defensive=model.regime==='Defensivo'
  const minQuant=Math.max(o.minQuant,defensive?90:80), minTrading=Math.max(o.minTrading,defensive?80:70),minDoti=Math.max(o.minDoti,defensive?90:80)
  const rows=q.rows.filter(x=>o.mode==='etf'?x.type==='ETF/vehículo':o.mode==='swing'?['Acción/ADR','ETF/vehículo'].includes(x.type):x.type==='Acción/ADR').map(x=>{
    const tr=technical.get(x.ticker), l=list.get(x.ticker), f=funds.get(x.ticker), m=medias.get(x.ticker)
    const p=report.inputs[x.ticker], date=report.date
    const stages=[]
    const ctx=aligned&&model.regime!=='Sin SPY'&&tr?.date===date
    stages.push(test(stageNames[0],ctx,true,ctx?'Cierre '+date+' · mercado '+model.regime+' · amplitud '+fmt(model.breadth*100)+'%'+(defensive?' · umbrales elevados.':'.'):'Faltan velas de la misma fecha, SPY o serie elegible.'))
    if(o.mode==='swing')stages.push(result(stageNames[1],'no aplica','Quant es complementario para swing; no bloquea.'))
    else stages.push(test(stageNames[1],quantAligned&&finite(x.score),x.signal==='Candidato'&&x.score>=minQuant&&x.coverage>=85,
      'Quant '+fmt(x.score)+' · '+x.signal+' · cobertura '+fmt(x.coverage)+'% · mínimo '+minQuant+(quantAligned?'':' · corte Quant '+q.date+' distinto de '+date)))
    if(o.mode==='swing')stages.push(result(stageNames[2],'no aplica','Trading de corto plazo; revisar resultados próximos y noticias antes de operar.'))
    else if(o.mode==='etf')stages.push(result(stageNames[2],'no aplica','ETF sin métricas corporativas: revisar prospecto, composición, costos y apalancamiento.'))
    else stages.push(fundamental(x,f,p?.radar,date))
    const valid=!!tr&&aligned
    stages.push(test(stageNames[3],valid,tr?.both&&tr.score>=minTrading&&tr.email.score>=minDoti,
      valid?'Trading '+tr.score+'/'+minTrading+' · Doti '+tr.email.score+'/'+minDoti+' · '+tr.label+' · '+tr.since[2]+(tr.both?'':' · '+(tr.email.missing?.join(', ')||'sin patrón o puntaje mínimo')):'Sin comparación técnica elegible al cierre.'))
    const t=tr?.t, e=tr?.email
    stages.push(test(stageNames[4],valid&&finite(t?.volume)&&finite(e?.obv),t?.trend&&e?.obv>0&&t?.volume>=.75&&e?.close>e?.ema200,
      valid?'Tendencia SMA50/SMA100 '+(t.trend?'alcista':'no alcista')+' · EMA200 '+(e.close>e.ema200?'superada':'no superada')+' · OBV '+(e.obv>0?'positivo':'no positivo')+' · Volumen '+fmt(t.volume,2)+'×; mínimo 0,75×.':'Sin datos de gráfico.'))
    const plan=pricePlan(t,e,l?.spark,p?.parcial)
    stages.push(test(stageNames[5],valid&&finite(plan?.rr)&&plan?.stop>0,plan?.rr>=o.minRR,
      plan?'Entrada US$'+fmt(plan.entry,2)+' · invalidación '+fmt(plan.stop,2)+' · objetivo histórico '+fmt(plan.target,2)+' · B/R '+fmt(plan.rr,2)+' (mín. '+o.minRR+').':'No hay estructura comparable con soporte y objetivo comprobable en el histórico disponible.'))
    const earning=f?.proximo_earnings?.fecha
    const days=earning?(Date.parse(earning)-Date.parse(date))/86400000:null
    // Para swing también se bloquea por earnings inmediatos conocidos.
    if(o.mode==='swing'&&x.type==='Acción/ADR'&&finite(days)&&days>=0&&days<=5){
      stages[2]=result(stageNames[2],'no pasa','Próximo balance dentro de cinco días naturales: '+earning+(f.proximo_earnings.estimado?' (estimado)':''))
    }
    const local={ratio:m?.cedear_ratio??null,price:m?.cedear_precio??null,volume:m?.cedear_volumen??null,ccl:m?.cedear_ccl_implicito??null,source:m?.cedear_fuente??null}
    const notes=[x.type==='Acción/ADR'?'Validar guidance oficial y noticias/earnings. Consenso no es guidance.':'Validar composición, comisiones, estructura y apalancamiento del ETF.',
      'Verificar spread y cotización ejecutable del CEDEAR en el broker; revisar concentración de cartera.','Confirmar soporte, resistencia y estructura semanal en el gráfico; niveles aproximados de cierres, no OHLC ni órdenes.',
      ...(local.ratio==null?['Ratio y datos locales no disponibles en el snapshot: confirmar en BYMA/broker.']:[]),
      ...(x.type==='Acción/ADR'&&p?.radar?.priorShares==null?['Dilución: no hay comparación de acciones emitidas.']:[]),
      ...(x.type==='Acción/ADR'&&!earning?['Fecha de balance no disponible.']:[])]
    const pending=stages.some(s=>s.state==='pendiente'), failed=stages.some(s=>s.state==='no pasa')
    const passed=!pending&&!failed
    const blockers=stages.filter(s=>['no pasa','pendiente'].includes(s.state)).length
    const outlook={epsForward:x.context?.eps_forward??null,revision:x.context?.revision_eps??null,upside:f?.upside_pct??null,analysts:f?.n_analistas??null,sourceDate:x.context?.source_date??null}
    return {ticker:x.ticker,cedear:x.cedear,name:x.name,type:x.type,sector:x.sector,outlook,quant:x.score,trading:tr?.score??null,doti:e?.score??null,stages,passed,pending,failed,blockers,plan,local,notes,earnings:earning??null}
  })
  const sortScore=r=>o.mode==='swing'?Math.min(r.trading??0,r.doti??0):(r.quant??0)
  rows.sort((a,b)=>Number(b.passed)-Number(a.passed)||Number(a.failed)-Number(b.failed)||sortScore(b)-sortScore(a)||(b.plan?.rr??0)-(a.plan?.rr??0)||a.ticker.localeCompare(b.ticker))
  const funnel=stageNames.map((name,i)=>({name,pass:rows.filter(r=>r.stages.slice(0,i+1).every(s=>['pasa','no aplica'].includes(s.state))).length,missing:rows.filter(r=>r.stages[i].state==='pendiente').length,fail:rows.filter(r=>r.stages[i].state==='no pasa').length}))
  return {date:report.date,quantDate:q.date,sourceDate:q.source_date,macro:d.macro?.actualizado,macroScore:d.macro?.regimen?.score,vix:d.macro?.vix?.valor,regime:model.regime,breadth:model.breadth,partial:!!report.inputs?.SPY?.parcial,
    thresholds:{...o,minQuant,minTrading,minDoti},aligned,quantAligned,rows,funnel,unclassified:q.rows.filter(x=>x.type==='Sin clasificar').length,universe:q.universe,passed:rows.filter(r=>r.passed).length,pending:rows.filter(r=>!r.failed&&r.pending).length}
}
