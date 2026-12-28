import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {buildRadar,technical,styles,setups,doti,strategies,compareSignals,terms} from '../src/lib/radar.mjs'

const horizons=[...terms,120,252]
const average=a=>a.reduce((s,v)=>s+v,0)/a.length
function stats(list){
  const r=list.map(x=>x[0]).sort((a,b)=>a-b), n=r.length
  const gains=r.filter(x=>x>0), losses=r.filter(x=>x<0)
  const round=x=>Math.round(x*100)/100
  return {n,avg:round(average(r)),median:round((r[Math.floor(n/2)]+r[Math.floor((n-1)/2)])/2),
    hits:round(100*gains.length/n),excess:round(average(list.map(x=>x[1]))),
    beat:round(100*list.filter(x=>x[1]>0).length/n),worst:round(r[0]),
    adverse:round(average(list.map(x=>x[2]))),
    pf:losses.length?round(-gains.reduce((a,b)=>a+b,0)/losses.reduce((a,b)=>a+b,0)):null}
}

// Event study. Every observation must have the same entry and exit dates as SPY.
export function study(events,bars,dates) {
  const table={}, spy=bars.get('SPY')
  const pos=new Map(dates.map((day,i)=>[day,i]))
  for(const [date,signals] of Object.entries(events)){
    const i=pos.get(date)
    if(i==null||i+5>=dates.length) continue
    const first=dates[i+1], benchmark=spy.get(first)?.[1]
    if(!benchmark) continue
    for(const [name,tickers] of Object.entries(signals)){
      for(const ticker of tickers){
        const series=bars.get(ticker), entry=series?.get(first)?.[1]
        if(!entry) continue
        let low=entry
        for(let j=1;j<=252&&i+j<dates.length;j++){
          const day=dates[i+j], close=series.get(day)?.[2]
          if(!close) break
          low=Math.min(low,close)
          if(!horizons.includes(j)) continue
          const ret=100*(close/entry-1), excess=ret-100*(spy.get(day)[2]/benchmark-1)
          const key=table[j]??={}
          ;(key[name]??=[]).push([ret,excess,100*(low/entry-1)])
        }
      }
    }
  }
  for(const groups of Object.values(table)) for(const k of Object.keys(groups)) groups[k]=stats(groups[k])
  return table
}

export function replay(bars,dates,latest={},local=null){
  const events={}, periods={}
  for(const [ticker,series] of bars){
    const c=[],vol=[]
    let previous=null, lastPattern=null
    for(const date of dates){
      const bar=series.get(date)
      if(!bar){previous=null;lastPattern=null;continue}
      const v=bar[3], avg=average(vol.slice(-20))
      c.push(Number(bar[2].toPrecision(4)))
      vol.push(v)
      const quote=bar[4]?.[9]??bar[2]
      const values=bar[4]?.slice(0,9)
      const email=doti(quote,values)
      const t=email&&technical(c,avg&&v?Number((v/avg).toFixed(2)):null)
      if(!t){previous=null;lastPattern=null;continue}
      const label=t.score>=70?t.label:null
      const flags=[!!label,email.active,!!label&&email.active]
      if(date===dates.at(-1)){
        latest[ticker]={close:quote,values,eligible:true,previous}
      }
      const record=key=>((events[date]??={})[key]??=[]).push(ticker)
      flags.forEach((on,i)=>{if(on&&!previous?.[i]) record(strategies[i])})
      if(label&&label!==lastPattern) record(label)
      previous=flags
      lastPattern=label
    }
  }
  if(local){
    const selected={}
    for(const [date,groups] of Object.entries(events)){
      for(const [name,tickers] of Object.entries(groups)){
        const subset=tickers.filter(k=>local.codes.has(k))
        if(subset.length) (selected[date]??={})[name]=subset
      }
    }
    local.history={Completo:study(selected,bars,dates)}
    const half=Math.floor(dates.length/2)
    local.history.Inicial=study(selected,bars,dates.slice(0,half))
    local.history.Reciente=study(selected,bars,dates.slice(half))
  }
  // Cortes cronológicos sin ajustar umbrales, salidas limitadas al final del bloque.
  for(const [i,key] of ['Inicial','Reciente'].entries()){
    const half=Math.floor(dates.length/2)
    periods[key]=study(events,bars,i?dates.slice(half):dates.slice(0,half))
  }
  return {...periods,Completo:study(events,bars,dates)}
}

export function publish(d,superRows,pub,state,file){
  if(!existsSync(file)) return
  const inputFile=join(dirname(file),'.radar-inputs')
  const inputs=existsSync(inputFile)?JSON.parse(readFileSync(inputFile,'utf8')):{}
  const model=buildRadar({...d,inputs}), date=model.date
  if(!date) return
  const bars=new Map(readFileSync(file,'utf8').trim().split('\n').map(line=>{
    const [ticker,rows]=JSON.parse(line)
    return [ticker,new Map(rows.filter(r=>r[0]<=date).map(r=>[r[0],r]))]
  }))
  if(!bars.get('SPY')?.has(date)) return
  const dates=[...bars.get('SPY').keys()].sort()
  const read=(path,def)=>existsSync(path)?JSON.parse(readFileSync(path,'utf8')):def
  const logPath=join(state,'radar_log.json'), log=read(logPath,{})
  const latest={}
  const localMarket={codes:new Set(Object.keys(inputs).filter(k=>inputs[k].cedear))}
  const history=replay(bars,dates,latest,localMarket)
  const common=compareSignals(model.trading,latest)
  const snapshot={}
  const valid=new Set(model.trading.map(r=>r.ticker))
  const add=(key,rows)=>{snapshot[key]=rows.filter(x=>valid.has(x.ticker)).map(x=>x.ticker)}
  const active=a=>a.filter(x=>x.active)
  add(strategies[0],active(common))
  add(strategies[1],common.filter(r=>r.email.active))
  add(strategies[2],common.filter(r=>r.both))
  add('Alpha',active(model.alpha))
  add('Multibagger',active(model.multi))
  for(const s of setups) add(s,active(common).filter(x=>x.label===s))
  for(const s of styles) add(s,active(model.alpha).filter(x=>x.tags.includes(s)))
  add('Super ≥62',superRows.filter(x=>x.etiqueta.startsWith('Compra')))
  add('Scanner diario',d.scanner_setups.filter(x=>x.corto?.status==='SETUP_LONG'))
  for(const frame of ['diario','semanal','mensual']) add('Screener '+frame,d.screener.filter(x=>x[frame]?.verdict==='COMPRA'))
  const keys=read(join(pub,'compra_desde.json'),{}).claves||{}
  for(const [key,title] of Object.entries({warren_80:'Warren ≥80',warren2_80:'WS2 ≥80',warren_70:'Warren ≥70',warren2_70:'WS2 ≥70',vcp:'VCP',candidato:'Candidatos',candidato_laxo:'Candidatos flexibles',oportunidades:'Oportunidades'})){
    if(keys[key]) add(title,Object.keys(keys[key].tickers).map(ticker=>({ticker})))
  }
  // No fechar con la rueda anterior datos conocidos durante la sesión actual.
  const spy=d.listado.acciones.find(x=>x.ticker==='SPY')
  const local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date(d.meta.ultima_actualizacion))
  if(!inputs.SPY?.parcial&&local===date&&valid.size) log[date]=snapshot
  const events={}, live={}
  let prev={}
  for(const day of Object.keys(log).sort()){
    if(day<dates.at(-550)){delete log[day];continue}
    events[day]={}
    for(const [name,list] of Object.entries(log[day])) events[day][name]=list.filter(t=>!prev[name]?.includes(t))
    prev=log[day]
  }
  for(const days of [30,90,180,365]){
    const start=Date.parse(date)-days*86400000
    live[days]=study(Object.fromEntries(Object.entries(events).filter(([day])=>Date.parse(day)>start)),bars,dates)
  }
  const report={date,inputs,first:dates[0],mid:dates[Math.floor(dates.length/2)],since:Object.keys(log).sort()[0],sessions:Object.keys(log).length,
    groups:Object.keys(snapshot),live,history,localHistory:localMarket.history,latest,coverage:common.length}
  writeFileSync(logPath,JSON.stringify(log))
  writeFileSync(join(pub,'radar.json'),JSON.stringify(report))
}
