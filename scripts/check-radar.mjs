import test from 'node:test'
import assert from 'node:assert/strict'
import {technical,buildRadar,doti,compareSignals,strategies,terms} from '../src/lib/radar.mjs'
import {study,replay} from './radar.mjs'
const prices=Array.from({length:180},(_,i)=>100+i*0.2+Math.sin(i))
const x={ticker:'SPY',vol_fecha:'2026-03-10',spark:[...prices,145],vol_ratio:2}
const make=(fund={},row=x)=>buildRadar({listado:{acciones:[row]},fundamentales:[{ticker:'SPY',moneda:'USD',...fund}],warren_score:{tickers:[{ticker:'SPY',rs_score:92}]}})
test('Trading independiente del balance y de la vela parcial',()=>{
 const a=make().trading[0]
 assert.equal(a.label,'Ruptura')
 assert.equal(a.active,true)
 assert.deepEqual(make({eps:-500,roe:-30},{...x,parcial:true,spark:[...x.spark,50]}).trading[0],a)
 assert.ok(Math.abs((a.t.target-a.t.entry)/(a.t.entry-a.t.stop)-2)<1e-9)
 assert.equal(technical(prices.slice(0,50),2),null)
 assert.equal(technical(prices,null),null)
 assert.equal(make({},{...x,stale:true}).trading.length,0)
})
test('Multibagger admite pérdidas, exige ventas y excluye ETF',()=>{
 const row={...x,radar:{growth:42,priorGrowth:21,cash:100,margin:11,priorMargin:6,earnings:22}}
 assert.equal(make().multi.length,0)
 assert.equal(make({eps:-1},row).multi[0].active,true)
 assert.equal(make({eps:-1},{...row,industria:'ETF'}).multi.length,0)
 assert.ok(make({},row).alpha[0].tags.includes('Fundamental Acceleration'))
})
test('Entrada siguiente, benchmark alineado y horizonte cerrado',()=>{
 const days=Array.from({length:7},(_,i)=>String(i))
 const series=n=>new Map(days.map((d,i)=>[d,[d,i===1?100:10,100+n*i,50]]))
 const bars=new Map([['SPY',series(1)],['ABC',series(2)]])
 const r=study({0:{A:['ABC']},2:{A:['ABC']}},bars,days)
 assert.equal(r[5].A.n,1)
 assert.equal(r[5].A.excess,5)
 assert.equal(r[5].A.avg,10)
 assert.equal(r[10],undefined)
 bars.get('ABC').delete('3')
 assert.deepEqual(study({0:{A:['ABC']}},bars,days),{})
})
test('La simulación detecta rupturas sin usar precios posteriores',()=>{
 const dates=Array.from({length:520},(_,i)=>String(i))
 const bars=new Map(dates.map((s,i)=>[s,[s,100+i,100+i,i%50===0?200:100,[88,90,95,55,1,1,1,83,120]]]))
 const sim=replay(new Map([['SPY',bars]]),dates)
 assert.ok(sim.Completo[5]['Ruptura'].n>0)
 assert.equal(sim.Reciente[5]['Ruptura'].excess,0)
})

test('El informe separado descarta la vela parcial sin modificar el listado',()=>{
 const row={...x,spark:[...x.spark,12]}
 const d={listado:{acciones:[row]},inputs:{SPY:{radarCurrency:'USD',parcial:true}}}
 assert.equal(buildRadar(d).trading[0].t.price,145)
 assert.equal(row.spark.at(-1),12)
})
test('Doti respeta los cortes inclusivos y los requisitos incluso con 85 puntos',()=>{
 const p=[90,95,99,50,1,3,4,80,120]
 assert.equal(doti(100,p).score,100)
 assert.equal(doti(100,p.with(3,70)).active,true)
 assert.equal(doti(100,p.with(3,70.1)).active,false)
 assert.equal(doti(100,p.with(4,0)).active,false)
 assert.equal(doti(100,p.with(2,100)).active,false)
 assert.equal(doti(100,p.with(1,80).with(6,-1)).score,80)
 assert.equal(doti(100,p.with(1,80).with(6,-1)).active,true)
 assert.equal(doti(100,p.with(1,80).with(5,-1)).active,false)
 assert.equal(doti(100,p.with(0,null)),null)
})
test('Intersección simultánea, antigüedad independiente y cobertura común',()=>{
 const p={eligible:true,previous:[true,false,false],close:100,values:[90,95,99,55,1,3,4,80,120]}
 const rows=compareSignals([{ticker:'A',active:true},{ticker:'B',active:false},{ticker:'C',active:true}],{A:p,B:p})
 assert.equal(rows.length,2)
 assert.deepEqual(rows.map(r=>r.both),[true,false])
 assert.deepEqual(rows[0].since,['Vigente','Nueva','Nueva'])
})
test('Los tres backtests comparten plazos y no duplican rachas',()=>{
 const dates=Array.from({length:520},(_,i)=>String(i))
 const series=new Map(dates.map((s,i)=>[s,[s,100+i,100+i,i%50===0?200:100,i>=199?[80,90,95,55,1,1,1,83,120]:null]]))
 const out=replay(new Map([['SPY',series]]),dates).Completo
 for(const h of terms){
   for(const name of strategies) assert.ok(out[h][name].n>0)
   assert.equal(out[h][strategies[1]].n,1)
   assert.equal(out[h][strategies[2]].n,out[h][strategies[0]].n)
 }
})
