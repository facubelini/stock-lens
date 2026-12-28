// Motor compartido entre navegador y seguimiento en Actions.
export const modes = {alpha:'Alpha', trading:'Trading técnico', multi:'Multibagger', ranking:'Efectividad'}
export const setups = ['Retroceso','Ruptura','Recuperación']
export const styles = ['Smart Pullback','Early Momentum','Deep Reversal','Fundamental Acceleration','Explosive Growth']
const mean = xs => xs.reduce((a,b)=>a+b,0)/xs.length
const pct = (a,b)=>100*(a/b-1)
const index = rows => new Map(rows?.map(x=>[x.ticker,x]))
const finite = Number.isFinite

// Cierres ajustados hasta t inclusive. Volumen relativo frente a las 20 ruedas previas.
export function technical(c, volume) {
  if (!c || c.length<127 || !finite(volume) || volume<0 || !c.slice(-127).every(v=>finite(v)&&v>0)) return null
  const price=c.at(-1), prev=c.at(-2), ma=n=>mean(c.slice(-n))
  const fast=ma(20), mid=ma(50), slow=ma(100), high=Math.max(...c.slice(-21,-1))
  const changes=c.slice(-14).map((v,i)=>v-c.at(i-15))
  const delta=mean(changes.map(Math.abs))
  if (!delta) return null
  const rsi=50+50*mean(changes)/delta
  const distance=pct(price,fast), up=price>prev, trend=mid>slow && price>mid
  const draw=pct(price,Math.max(...c.slice(-126)))
  const momentum=pct(price,c.at(-64))
  const breakout=price>high && volume>=1.25 && trend
  const pull=trend && up && distance>=-2 && distance<=4 && draw<=-3 && rsi>=38 && rsi<=65
  const reversal=draw<=-15 && prev<=mean(c.slice(-21,-1)) && price>fast && up && volume>=1
  const label=breakout?setups[1]:pull?setups[0]:reversal?setups[2]:null
  const parts=[
    ['Tendencia', (trend?15:0)+(price>fast?10:0),25],
    ['Impulso', (up?10:0)+(rsi>=40&&rsi<=72?10:0),20],
    ['Volumen relativo',volume>=1.5?20:volume>=1.25?16:volume>=1?12:volume>=0.75?6:0,20],
    ['Patrón activo',label?25:0,25],
    ['Extensión sobre SMA20',Math.abs(distance)<=6?10:0,10],
  ]
  const entry=price+0.15*delta, risk=Math.max(2*delta,price*0.012)
  if(entry<=risk) return null
  return {price,entry,stop:entry-risk,target:entry+2*risk,risk,rsi,volume,draw,momentum,trend,
    fast,mid,slow,high,label,parts,score:sum(parts)}
}
const sum = parts=>parts.reduce((s,p)=>s+p[1],0)
const points = (v,cut,w)=>finite(v)&&v>=cut?w:0
export function buildRadar(d) {
  const ws=index(d.warren_score?.tickers), funds=index(d.fundamentales), med=index(d.medias)
  const list=(d.listado?.acciones||[]).map(x=>({...x,...d.inputs?.[x.ticker]})), result={alpha:[],multi:[],trading:[]}
  const spy=list.find(x=>x.ticker==='SPY'&&!x.stale)
  const market=technical(spy?.parcial?spy.spark?.slice(0,-1):spy?.spark,spy?.vol_ratio)
  const group=[]
  for(const x of list){
    const f=funds.get(x.ticker), m=med.get(x.ticker)
    if(x.stale||(x.radarCurrency??f?.moneda)!=='USD'||!x.vol_fecha||x.vol_fecha!==spy?.vol_fecha) continue
    const c=x.spark?.slice()
    if(x.parcial) c?.pop()
    const t=technical(c,x.vol_ratio)
    if(!t) continue
    const base={ticker:x.ticker,name:x.nombre,date:x.vol_fecha,cedear:x.cedear||m?.cedear_ticker,t}
    result.trading.push({...base,label:t.label||'Sin patrón',score:t.score,parts:t.parts,active:!!t.label&&t.score>=70})
    group.push({x,f,t,base})
  }
  const breadth=group.length?group.filter(r=>r.t.price>r.t.mid).length/group.length:0
  const regime=!market?'Sin SPY':market.price<market.slow?'Defensivo':breadth<0.45?'Selectivo':market.trend?'Alcista':'Lateral'
  const context=regime==='Alcista'?10:regime==='Selectivo'?5:regime==='Lateral'?4:0
  for(const {x,f,t,base} of group){
    if(!f||f.stale||x.industria==='ETF'||x.radarFund) continue
    const rs=ws.get(x.ticker)?.rs_score
    if(!finite(rs)) continue
    const {growth:g,earnings:e,cash,forward,margin,priorGrowth,priorMargin,priorForward,priorShares,shares}=x.radar||{}
    const accel=finite(g)&&finite(priorGrowth)&&g>priorGrowth
    const expansion=finite(margin)&&finite(priorMargin)&&margin>priorMargin
    const revision=finite(forward)&&finite(priorForward)&&forward>priorForward
    const upside=f.n_analistas>=3?f.upside_pct:null
    const metrics={ 'Fuerza relativa':rs,'Ventas interanuales %':g,'Beneficios interanuales %':e,
      'Margen operativo %':margin,'Margen neto %':f.profit_margin,'ROE %':f.roe,'Deuda / patrimonio %':f.debt_to_equity,
      'FCF (moneda contable)':cash,'EPS futuro estimado':forward,'Potencial consenso %':upside,
      'Ventas, registro previo %':priorGrowth,'Margen operativo previo %':priorMargin,'EPS futuro previo':priorForward,
      'Acciones en circulación':shares,'Acciones, registro previo':priorShares}
    const quality=points(g,10,5)+points(e,10,4)+points(cash,1,3)+points(f.roe,12,3)+points(f.profit_margin,5,3)+(accel||expansion?2:0)
    const forecast=points(upside,10,6)+(revision?5:0)+(finite(forward)&&finite(f.eps)&&forward>f.eps?4:0)
    const tilt=regime==='Defensivo'?styles[3]:regime==='Alcista'?styles[1]:regime==='Selectivo'?styles[0]:styles[2]
    const parts=[['Fortaleza',Math.round(rs/5),20],['Retroceso', (t.trend?8:0)+(t.draw<=-4&&t.draw>=-25?8:0)+(t.rsi>=38&&t.rsi<=62?4:0),20],
      ['Resultados',quality,20],['Expectativas',forecast,15],['Volumen comprador',t.price>t.fast?points(t.volume,1,6)+points(t.volume,1.5,4):0,10],
      ['Mercado',context,10],['Riesgo',t.risk/t.price<=0.05?5:0,5]]
    const tags=[]
    if(t.trend&&t.draw<=-4&&t.draw>=-25&&rs>=65) tags.push(styles[0])
    if(t.trend&&t.momentum>0&&t.price>=0.95*t.high&&t.volume>=1) tags.push(styles[1])
    if(t.draw<=-20&&t.price>t.fast&&t.rsi>=45) tags.push(styles[2])
    if(accel&&g>=10&&(expansion||e>=15)) tags.push(styles[3])
    if(g>=25&&rs>=70&&t.momentum>0) tags.push(styles[4])
    if(tags.includes(tilt)) tags.sort((a,b)=>Number(b===tilt)-Number(a===tilt))
    const score=sum(parts)
    result.alpha.push({...base,metrics,parts,score,tags,label:tags.join(' · ')||'Sin estrategia',active:tags.length>0&&score>=(regime==='Defensivo'?75:70)&&quality>=5&&finite(g)})
    if(!finite(g)) continue
    const multi=[['Ventas',points(g,20,20)+points(g,40,5)+(accel?5:0),30],
      ['Beneficios y margen',points(e,15,10)+points(margin,5,5)+(expansion?5:0),20],
      ['Caja y deuda',points(cash,1,10)+(finite(f.debt_to_equity)&&f.debt_to_equity>=0&&f.debt_to_equity<100?5:0),15],
      ['Dilución',priorShares>0&&shares>0&&shares<=priorShares*1.02?5:0,5],
      ['Liderazgo',Math.round(rs*0.15),15],['Capitalización USD',f.market_cap_usd>0&&f.market_cap_usd<5e10?5:0,5],
      ['Expectativas',points(upside,15,5)+(revision?5:0),10]]
    result.multi.push({...base,metrics:{...metrics,'Capitalización USD':f.market_cap_usd},score:sum(multi),parts:multi,
      label:f.eps>0?'Rentable':finite(f.eps)?'Emergente':'Sin EPS',active:g>=20&&sum(multi)>=65})
  }
  return {...result,regime,breadth,date:spy?.vol_fecha}
}

export const strategies=['Trading técnico','Doti Screener','Confluencia técnica']
export const terms=[5,10,20,30,60]
export function doti(close,values){
  if(!finite(close)||close<=0||!Array.isArray(values)||values.length!==9||!values.every(finite)) return null
  const [ema200,ema150,sma30,rsi,hist,obv,smi,support,resistance]=values
  const rules=[
    ['Cierre > EMA200',close>ema200,25,true],
    ['EMA150 > EMA200',ema150>ema200,15,false],
    ['Cierre > SMA30',close>sma30,15,true],
    ['RSI14 entre 50 y 70',rsi>=50&&rsi<=70,15,true],
    ['MACD > señal',hist>0,15,true],
    ['OBV > EMA20',obv>0,10,false],
    ['SMI > señal',smi>0,5,false],
  ]
  const parts=rules.map(([name,ok,w,required])=>[name+(required?' *':''),ok?w:0,w])
  const score=sum(parts), missing=rules.filter(([,ok,,required])=>required&&!ok).map(([name])=>name)
  const active=score>=80&&!missing.length
  return {score,parts,active,missing,close,ema200,ema150,sma30,rsi,hist,obv,smi,support,resistance}
}

// Misma intersección por cierre para las tres vistas, incluso con descartados.
export function compareSignals(rows,latest){
  return rows.flatMap(row=>{
    const signal=latest?.[row.ticker]
    const email=doti(signal?.close,signal?.values)
    if(!email||!signal.eligible) return []
    const both=row.active&&email.active
    const fresh=signal.previous
    return [{...row,email,both,since:[row.active,email.active,both].map((v,i)=>
      !v?'Descartada':!fresh?'Sin previo':fresh[i]?'Vigente':'Nueva')}]
  })
}
