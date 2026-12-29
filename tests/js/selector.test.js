import {describe,it,expect} from 'vitest'
import {runSelector, pricePlan} from '../../src/lib/selector.mjs'
import {technical} from '../../src/lib/radar.mjs'
const date='2026-12-24'
const c=Array.from({length:160},(_,i)=>50+i*.35+2*Math.sin(i*.4))
c.push(125,110,108,105,104,102,100,98,97,96,95,94,94,95,96,97,98,99,100,101)
const factor=Object.fromEntries(['Momentum','Valoración','Calidad','Crecimiento','Riesgo','Estadística'].map(k=>[k,{score:85}]))
const metrics=['ey','fy','rev','eps','opm','debt','rs6'].map(key=>({key,value:10,percentile:80}))
const tickers=['SPY','TEST','MISSING','FAIL','FUND']
const fixture=()=>{
 const rows=tickers.slice(1).map(ticker=>({ticker,cedear:ticker,name:ticker,type:ticker==='FUND'?'ETF/vehículo':'Acción/ADR',score:ticker==='MISSING'?null:95,signal:ticker==='MISSING'?'Datos insuficientes':'Candidato',coverage:95,factors:factor,metrics}))
 const doti={close:101,values:[80,90,98,55,1,1,1,100,125],eligible:true,previous:[false,false,false]}
 return {quant:{rows,date,daily:true,universe:4},radar:{date,inputs:Object.fromEntries(tickers.map(t=>[t,{parcial:false,radarCurrency:'USD',radar:{shares:100,priorShares:100}}])),latest:{TEST:doti,FAIL:{...doti,values:[120,90,98,55,1,1,1,100,125]},FUND:doti}},
 listado:{acciones:tickers.map(ticker=>({ticker,nombre:ticker,spark:c.slice(),vol_ratio:1.3,vol_fecha:date}))},
 fundamentales:tickers.map(ticker=>({ticker,moneda:'USD',proximo_earnings:{fecha:'2027-02-01'}})),medias:[],warren_score:{tickers:[]}}
}
describe('Selector integral',()=>{
 it('evalúa los motores existentes y no simula un objetivo de 2R',()=>{
  const d=fixture(),r=runSelector(d),x=r.rows.find(x=>x.ticker==='TEST')
  expect(x.stages[3].state).toBe('pasa')
  expect(x.stages[5].state).toBe('no pasa')
  expect(x.passed).toBe(false)
  expect(x.plan.target).toBeLessThan(125)
  expect(r.funnel.every((s,i)=>i===0||s.pass<=r.funnel[i-1].pass)).toBe(true)
 })
 it('aprueba una oportunidad sintética que supera realmente cada etapa',()=>{
  const d=fixture(), c=Array.from({length:160},(_,i)=>35+i*.37)
  c.push(120,106,103,100.2,99.5,100.2,99.8,100.5,99.5,100.4,99.8,100.4,99.7,100.3,100.1,100.6,100.3,100.1,100.5,101)
  d.listado.acciones.forEach(x=>x.spark=c)
  d.radar.latest.TEST={...d.radar.latest.TEST,values:[80,90,98,55,1,1,1,99.5,120]}
  const r=runSelector(d),x=r.rows.find(x=>x.ticker==='TEST')
  expect(x.passed).toBe(true);expect(x.stages.every(s=>s.state==='pasa')).toBe(true)
  expect(x.plan.rr).toBeGreaterThan(2);expect(r.passed).toBe(1)
 })
 it('bloquea cuando falta score o la fecha del Quant difiere',()=>{
  const d=fixture(),r=runSelector(d)
  expect(r.rows.find(x=>x.ticker==='MISSING').stages[1].state).toBe('pendiente')
  d.quant.date='2026-12-23'
  expect(runSelector(d).rows.every(x=>x.stages[1].state==='pendiente')).toBe(true)
 })
 it('no mezcla cortes Radar y listado ni cuenta fallos obligatorios',()=>{
  const d=fixture();d.radar.date='2026-12-23';const r=runSelector(d)
  expect(r.aligned).toBe(false)
  expect(r.passed).toBe(0)
  const correct=runSelector(fixture());expect(correct.rows.find(x=>x.ticker==='FAIL').stages[3].state).toBe('no pasa')
 })
 it('separa ETF y swing, y frena un balance cercano incluso en swing',()=>{
  const d=fixture();d.fundamentales.find(x=>x.ticker==='TEST').proximo_earnings.fecha='2026-12-26'
  const etf=runSelector(d,{mode:'etf'});expect(etf.rows).toHaveLength(1);expect(etf.rows[0].stages[2].state).toBe('no aplica')
  const swing=runSelector(d,{mode:'swing'});expect(swing.rows.find(x=>x.ticker==='TEST').stages[2].state).toBe('no pasa')
  expect(swing.rows.every(x=>x.stages[1].state==='no aplica')).toBe(true)
 })
 it('un plan de riesgo es verificable y no fabrica resistencia ausente',()=>{
  const a=Array.from({length:150},(_,i)=>80+i*.1);a.push(110,90,91,92,93,94,95,96,97,98,99,100)
  const t={price:100,entry:100.1},e={close:100,support:98,resistance:110}
  const plan=pricePlan(t,e,a,false);expect(plan.rr).toBeGreaterThan(2)
  expect(plan.target).toBe(110)
  expect(pricePlan(t,{...e,close:120},a,false)).toBeNull()
  const b=Array.from({length:151},(_,i)=>80+i*(20/150));expect(pricePlan(t,{...e,resistance:100},b,false).rr).toBeNull()
 })
})
