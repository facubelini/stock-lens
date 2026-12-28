"""Stock Lens Quant v1 — multifactor experimental, sin solicitudes de red.

Calcula el ranking con datos publicados del propio pipeline. Simulación
mensual de la misma lógica, retrasando la ejecución un mes (no operar al
cierre que genera la señal). No usa fundamentales actuales en el pasado.
"""
from __future__ import annotations

import argparse
import bisect
import calendar
import datetime as dt
import json
import gzip
import math
import statistics as stats
from collections import defaultdict
from pathlib import Path

VERSION = 1
WEIGHTS = {"Momentum": 25, "Valoración": 20, "Calidad": 20, "Crecimiento": 15,
           "Riesgo": 10, "Estadística": 10}
COST = .002  # por lado, hipotético, USD
MIN_PEERS = 5
MIN_COVERAGE = 80
FUNDS = {"ETF", "MUTUALFUND"}
DAYS = dt.timedelta


def read(path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def finite(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def positive(v):
    return finite(v) and v > 0


def asdate(s):
    return dt.date.fromisoformat(s[:10])


def monthend(d):
    return d.replace(day=calendar.monthrange(d.year, d.month)[1])


def month_shift(d, n):
    a, m = divmod(d.year * 12 + d.month - 1 + n, 12)
    return dt.date(a, m + 1, calendar.monthrange(a, m + 1)[1])


def rtn(a, b):
    return (a / b - 1) * 100 if positive(a) and positive(b) else None


def percentile(value, values):
    """Midrank, empates al 50%; 0 y 100 no son certidumbre."""
    if not finite(value) or len(values) < MIN_PEERS:
        return None
    # Evita que un extremo numérico domine un score.
    return 100 * (sum(x < value for x in values) + .5 * sum(x == value for x in values)) / len(values)


def rounded(x):
    return round(x, 2) if finite(x) else None


def stat_prior(own, spy, partial=False):
    """Probabilidad histórica suavizada, no una proyección calibrada.

    Condición: signo de exceso de retorno de 3 meses, observado en t.
    Solo resultados t+1 conocidos hasta la fecha señal; 36 meses previos.
    """
    if len(own) < 5:
        return None, 0
    current = (own[-1] / own[-4] - spy[-1] / spy[-4]) >= 0
    results = []
    for j in range(max(3, len(own) - 37), len(own) - (2 if partial else 1)):
        same = (own[j] / own[j-3] - spy[j] / spy[j-3] >= 0) == current
        if same:
            results.append(own[j+1] / own[j] > spy[j+1] / spy[j])
    n = len(results)
    # 4 pseudoobservaciones al 50%, para no sobreinterpretar muestras pequeñas.
    return (100 * (sum(results) + 2) / (n + 4) if n >= 8 else None), n


def price_metrics(own, spy, partial=False):
    """Series alineadas, ajustadas por dividendos/splits, sin saltar huecos."""
    if len(own) < 13:
        return {}, 0
    r3 = rtn(own[-1], own[-4]) - rtn(spy[-1], spy[-4])
    r6 = rtn(own[-1], own[-7]) - rtn(spy[-1], spy[-7])
    r12 = rtn(own[-2], own[-13])  # 12-1 (excluye el último período)
    # La rueda actual se trata como mes parcial únicamente para momentum;
    # riesgo y resultados históricos usan períodos mensuales completos.
    history_own=own[:-1] if partial else own
    history_spy=spy[:-1] if partial else spy
    if len(history_own)<13: return {"rs3":r3,"rs6":r6,"ret12m1":r12},0
    o = [history_own[i] / history_own[i-1] - 1 for i in range(len(history_own)-12, len(history_own))]
    s = [history_spy[i] / history_spy[i-1] - 1 for i in range(len(history_spy)-12, len(history_spy))]
    vol = stats.stdev(o) * math.sqrt(12) * 100
    sv = stats.variance(s)
    beta = stats.covariance(o, s) / sv if sv > 0 else None
    peak, draw = history_own[-13], 0
    for p in history_own[-12:]:
        peak = max(peak, p)
        draw = min(draw, rtn(p, peak))
    chance, n = stat_prior(own, spy, partial)
    return {"rs3": r3, "rs6": r6, "ret12m1": r12, "vol": vol, "draw": draw,
            "beta": abs(beta) if finite(beta) else None, "chance": chance}, n


LABELS = {
    "rs3": "Exceso vs SPY 3 meses (pp)", "rs6": "Exceso vs SPY 6 meses (pp)",
    "ret12m1": "Retorno 12–1 meses (%)", "ey": "Earnings yield (%)",
    "fy": "FCF yield (%)", "by": "Book yield (%)", "own_value": "Valuación vs histórico (percentil)",
    "opm": "Margen operativo TTM (%)", "netm": "Margen neto TTM (%)",
    "fcfm": "Margen FCF TTM (%)", "roe": "ROE aproximado (%)", "debt": "Deuda neta/patrimonio (%)",
    "rev": "Ventas TTM interanual (%)", "eps": "EPS TTM interanual (%)",
    "acc": "Aceleración de ventas (pp)", "vol": "Volatilidad anualizada (%)",
    "draw": "Drawdown 12 meses (%)", "beta": "|Beta| mensual vs SPY",
    "chance": "Frecuencia histórica suavizada de superar SPY (%)",
}
# (métrica, peso, mayor mejor, comparar sector)
PRICE = {
    "Momentum": [("rs3", 9, True, False), ("rs6", 9, True, False), ("ret12m1", 7, True, False)],
    "Riesgo": [("vol", 4, False, False), ("draw", 4, True, False), ("beta", 2, False, False)],
    "Estadística": [("chance", 10, True, False)],
}
CORE = {
    "Valoración": [("ey", 7, True, True), ("fy", 7, True, True), ("own_value", 6, True, False)],
    "Calidad": [("opm", 7, True, True), ("fcfm", 7, True, True), ("debt", 6, False, True)],
    "Crecimiento": [("rev", 6, True, True), ("eps", 6, True, True), ("acc", 3, True, True)],
}
FIN = {**CORE, "Valoración": [("ey", 7, True, True), ("by", 7, True, True), ("own_value", 6, True, False)],
       "Calidad": [("netm", 10, True, True), ("roe", 10, True, True)]}


# Cache SEC en formato reducido del pipeline existente. Solo conceptos de
# balance explícitos, primera presentación; sin reconstruir valores de hoy.
BALANCE_TAGS = {
    "cash": ["us-gaap/CashAndCashEquivalentsAtCarryingValue","ifrs-full/CashAndCashEquivalents"],
    "long": ["us-gaap/LongTermDebtNoncurrent","us-gaap/LongTermDebtAndFinanceLeaseObligationsNoncurrent",
             "ifrs-full/NoncurrentPortionOfNoncurrentBorrowings","ifrs-full/NoncurrentBorrowings"],
    "short": ["us-gaap/DebtCurrent","us-gaap/LongTermDebtCurrent",
              "us-gaap/LongTermDebtAndCapitalLeaseObligationsCurrent",
              "ifrs-full/CurrentBorrowings","ifrs-full/CurrentPortionOfNoncurrentBorrowings"],
    "equity": ["us-gaap/StockholdersEquity","ifrs-full/EquityAttributableToOwnersOfParent","ifrs-full/Equity"],
}
def balance_points(path, currency):
    if not path or not currency:
        return []
    try:
        with gzip.open(path,"rt",encoding="utf-8") as stream:
            facts=json.load(stream).get("facts",{})
    except (OSError,ValueError):
        return []
    concepts={}
    for key,tags in BALANCE_TAGS.items():
        found={}
        for rank,tag in enumerate(tags):
            for start,end,v,filed,_form in facts.get(tag,{}).get(currency,[]):
                if start or not end or not filed or not finite(v):
                    continue
                e,f=asdate(end),asdate(filed)
                if f<e: continue
                order=(f,rank)
                if e not in found or order<found[e][0]:
                    found[e]=(order,v)
        concepts[key]=found
    result=[]
    for e,((f,_),equity) in concepts["equity"].items():
        if not positive(equity): continue
        result.append({"end":e,"filed":f,"equity":equity})
        others=[concepts[k].get(e) for k in ("long","short","cash")]
        if all(x is not None and x[1]>=0 for x in others):
            latest=max([f]+[x[0][0] for x in others])
            debt=(others[0][1]+others[1][1]-others[2][1])*100/equity
            result.append({"end":e,"filed":latest,"equity":equity,"debt":debt})
    return result


class Fundamental:
    def __init__(self, d, cache=None):
        self.d = d or {}
        self.balance = balance_points(cache, self.d.get("moneda"))
        self.ttm = self.d.get("ttm") or {}
        self.week = self.d.get("semanal") or {}
        self.dates = []
        if self.week.get("inicio") and self.week.get("precio"):
            start = asdate(self.week["inicio"])
            self.dates = [start + DAYS(days=7*i) for i in range(len(self.week["precio"]))]
            self.dates[-1] = asdate(self.week["ultima"])
        self.valid_value = (self.d.get("moneda") == "USD" and not self.d.get("adr_ratio_estimado")
                            and self.d.get("acciones_fuente") in {"portada", "balance", "diluidas"})
        # Los TTM de SEC tienen fecha individual de presentación. No usar
        # trimestres.conocido (fecha mínima entre conceptos distintos).
        self.points = {}
        for key, rows in self.ttm.items():
            if isinstance(rows, list):
                self.points[key] = sorted((asdate(f), asdate(e), v) for e,f,v in rows if e and f and finite(v))

    def point(self, key, cutoff):
        rows = self.points.get(key, [])
        valid = [(f, e, v) for f, e, v in rows if f <= cutoff and e <= cutoff and
                 (cutoff-e).days <= self.ttm.get("vigencia", {}).get(key, 200)]
        return max(valid, key=lambda x: (x[1], x[0])) if valid else None

    def val(self, key, cutoff):
        p = self.point(key, cutoff)
        return p[2] if p else None

    def metrics(self, day, financial):
        # Precio contable semanal y filings con siete días de colchón: no
        # sabemos hora exacta de publicación ni hora de rollover semanal.
        cutoff = day - DAYS(days=7)
        if not self.d.get("disponible"):
            return {}, None
        atraso = self.d.get("atraso_sec") or {}
        if atraso.get("ultimo_filing") and asdate(atraso["ultimo_filing"]) <= cutoff:
            return {}, None
        values = {"opm": self.val("m_oper", cutoff), "netm": self.val("m_neto", cutoff),
                  "fcfm": self.val("m_fcf", cutoff), "rev": self.val("rev_yoy", cutoff),
                  "eps": self.val("eps_yoy", cutoff)}
        cur = self.point("rev_yoy", cutoff)
        # Cambio entre observaciones de ventas de períodos distintos.
        prev = [p for p in self.points.get("rev_yoy", []) if cur and p[0] <= cutoff and p[1] < cur[1]]
        values["acc"] = cur[2] - max(prev, key=lambda x: (x[1], x[0]))[2] if prev else None
        i = bisect.bisect_right(self.dates, cutoff)-1
        value_date = None
        if self.valid_value and i >= 0 and (cutoff-self.dates[i]).days <= 21:
            value_date = self.dates[i].isoformat()
            def get(k, j=i):
                a = self.week.get(k, [])
                return a[j] if 0 <= j < len(a) and finite(a[j]) else None
            def ey(j):
                p = get("pe", j)
                return 100/p if positive(p) else None
            def by(j):
                p = get("pb", j)
                return 100/p if positive(p) else None
            values.update(ey=ey(i), fy=get("fcf_yield"), by=by(i))
            lo = bisect.bisect_left(self.dates, cutoff-DAYS(days=365*5))
            ranks = []
            for fn in [ey, by if financial else lambda j:get("fcf_yield", j)]:
                a = fn(i)
                h = [v for j in range(lo,i) if finite(v := fn(j))]
                if len(h) >= 26:
                    ranks.append(percentile(a,h))
            ranks = [p for p in ranks if finite(p)]
            values["own_value"] = stats.mean(ranks) if len(ranks) == 2 else None
        # Balance a fecha de presentación individual, sin rellenar deuda
        # faltante con cero ni tomar la fecha mínima de múltiples conceptos.
        max_age = 200 if self.d.get("frecuencia")=="trimestral" else 460
        available = [p for p in self.balance if p["filed"]<=cutoff and
                     0 <= (cutoff-p["end"]).days <= max_age]
        if available:
            latest=max(available,key=lambda p:(p["end"],p["filed"],"debt" in p))
            values["debt"]=latest.get("debt")
            ni=self.point("ni",cutoff)
            if ni and ni[1]==latest["end"] and positive(latest.get("equity")):
                values["roe"]=100*ni[2]/latest["equity"]
        return values, value_date


def grouped_rank(rows):
    """Métricas comparables por categoría; sector primero, industria cuando n>=5."""
    pools = defaultdict(list)
    for r in rows:
        for k, v in r["metrics"].items():
            if not finite(v):
                continue
            for group in [(r["type"],), (r["type"],r["financial"]), (r["type"],r["financial"],r["sector"]),
                          (r["type"],r["financial"],r["sector"],r["industry"])]:
                pools[(k,group)].append(v)
    result = []
    for r in rows:
        isfund = r["type"] == "ETF/vehículo"
        spec = PRICE if isfund else {**PRICE, **(FIN if r["financial"] else CORE)}
        total = sum(WEIGHTS[k] for k in spec)
        coverage = points = 0
        factors, metrics = {}, []
        for factor, definitions in spec.items():
            w = WEIGHTS[factor]
            obtained = avail = 0
            for k, weight, higher, sector in definitions:
                v = r["metrics"].get(k)
                peer = "No disponible"
                p = None
                if finite(v):
                    if k in {"chance", "own_value"}:
                        p, peer = v, "Historia propia"
                    else:
                        groups = [(r["type"],)]
                        if sector:
                            groups = [(r["type"],r["financial"],r["sector"],r["industry"]),
                                      (r["type"],r["financial"],r["sector"]), (r["type"],r["financial"])]
                        for group in groups:
                            values = pools[(k,group)]
                            p = percentile(v,values)
                            if p is not None:
                                if not higher: p = 100-p
                                peer = ("Industria" if len(group)==4 else "Sector" if len(group)==3
                                        else "Tipo comparable" if len(group)==2 else "Tipo de activo")
                                peer += f" (n={len(values)})"
                                break
                if finite(p):
                    obtained += p * weight / 100
                    avail += weight
                metrics.append({"key": k, "label": LABELS[k], "factor": factor, "value": rounded(v),
                                "percentile": rounded(p), "weight": weight, "peer": peer})
            points += obtained
            coverage += avail
            factors[factor] = {"score": rounded(100*obtained/avail) if avail >= w/2 else None,
                               "points": rounded(obtained), "available": avail, "weight": w}
        cov = 100*coverage/total
        score = None
        if cov >= MIN_COVERAGE and all(x["score"] is not None for x in factors.values()):
            score = rounded(100*points/coverage)
        mom = factors["Momentum"]["score"]
        # La evidencia de entrada se limita a hipótesis de screener; no trade.
        out = {k:v for k,v in r.items() if k != "metrics"}
        out.update(composite=score, coverage=rounded(cov), factors=factors, metrics=metrics,
                   _relative=r["metrics"].get("rs6"))
        result.append(out)
    # Percentil del compuesto: 80 significa top 20% entre activos evaluables
    # de su mismo tipo, no una rentabilidad esperada ni probabilidad de éxito.
    composites=defaultdict(list)
    for r in result:
        if finite(r["composite"]): composites[r["type"]].append(r["composite"])
    for r in result:
        score=rounded(percentile(r["composite"],composites[r["type"]]))
        relative=r.pop("_relative")
        mom=r["factors"]["Momentum"]["score"]
        if score is None: signal="Datos insuficientes"
        elif score>=80 and r["coverage"]>=85 and mom>=60 and finite(relative) and relative>0: signal="Candidato"
        elif score>=65: signal="Vigilar"
        elif score<35: signal="Riesgo / revisar"
        else: signal="Neutral"
        r.update(score=score,signal=signal)
    return sorted(result,key=lambda r:(r["type"],r["score"] is None,-(r["score"] or 0),r["ticker"]))


class Quant:
    def __init__(self, pub, universe, edgar_cache=None):
        self.pub, self.universe = pub, universe
        self.listed = {r["ticker"]:r for r in (read(pub/"listado.json",{}) or {}).get("acciones",[])}
        self.funds = {r["ticker"]:r for r in read(pub/"fundamentales.json",[]) or []}
        self.radar = read(pub/"radar.json",{}) or {}
        self.inputs = self.radar.get("inputs",{})
        self.daily_date = None
        self.meta = read(pub/"meta.json",{}) or {}
        spy = self.listed.get("SPY",{})
        if self.radar.get("date") == spy.get("vol_fecha") and spy.get("spark") and not spy.get("stale"):
            self.daily_date = asdate(spy["vol_fecha"])
            # El radar puede haber quedado de otra corrida; no marcar como
            # nueva una vela que no comparte su fecha y estado.
            if self.inputs.get("SPY",{}).get("parcial") is None:
                self.daily_date=None
        self.monthly = {}
        self.fundamental = {}
        for symbol in set(universe)|{"SPY"}:
            rows = read(pub/"mensual"/f"{symbol}.json",[]) or []
            self.monthly[symbol] = {asdate(r["fecha"]):r["cierre"] for r in rows if positive(r.get("cierre"))}
            history=read(pub/"fundamental"/f"{symbol}.json",{}) or {}
            cik=history.get("cik")
            cache=edgar_cache/f"{cik}.json.gz" if edgar_cache and cik else None
            self.fundamental[symbol] = Fundamental(history,cache)

    def type_for(self,t):
        x,f=self.listed.get(t,{}),self.funds.get(t,{})
        if self.inputs.get(t,{}).get("radarFund") or x.get("industria")=="ETF" or f.get("industria")=="ETF":
            return "ETF/vehículo"
        if not x or not f: return "Sin clasificar"
        return "Acción/ADR"

    def price_series(self, t, day, current=False):
        current_month=monthend(day)
        # Toda fecha final de mes debe preceder el corte si es una rueda parcial.
        month = current_month if day==current_month and not current else month_shift(current_month,-1)
        a,b=[],[]
        if current and self.daily_date==day:
            for sym,arr in [(t,a),("SPY",b)]:
                x=self.listed.get(sym,{})
                inp=self.inputs.get(sym,{})
                spark=x.get("spark") or []
                # No usar la vela intradiaria: inputs del radar identifica parcial.
                if x.get("stale") or x.get("vol_fecha")!=day.isoformat() or "parcial" not in inp:
                    return [],[]
                p=(spark[-2] if len(spark)>=2 else None) if inp["parcial"] else (spark[-1] if spark else None)
                # No usar datos intradiarios para una serie incompleta.
                if not positive(p) or (inp.get("radarCurrency") or self.funds.get(sym,{}).get("moneda"))!="USD":
                    return [],[]
                arr.append(p)
        while True:
            x,y=self.monthly.get(t,{}).get(month),self.monthly["SPY"].get(month)
            if not positive(x) or not positive(y): break
            a.append(x); b.append(y)
            month=month_shift(month,-1)
        return a[::-1],b[::-1]

    def snapshot(self,day,current=False,extras=False):
        rows=[]
        for t,cedear in self.universe.items():
            f=self.funds.get(t,{})
            kind=self.type_for(t)
            financial=f.get("sector")=="Financial Services"
            base={"ticker":t,"cedear":cedear,"name":self.listed.get(t,{}).get("nombre",t),
                  "sector":f.get("sector") or "Sin sector","industry":f.get("industria") or "Sin industria",
                  "financial":financial,"type":kind}
            own,spy=self.price_series(t,day,current)
            m,n=price_metrics(own,spy,current)
            value_date=None
            if kind=="Acción/ADR" and m:
                fm,value_date=self.fundamental[t].metrics(day,financial)
                m.update(fm)
            if kind=="Sin clasificar": m={}
            base.update(metrics=m,stat_n=n,value_date=value_date,price=rounded(own[-1]) if own else None)
            if extras:
                radar=self.inputs.get(t,{}).get("radar",{})
                forward, prior=radar.get("forward"),radar.get("priorForward")
                base["context"]={"eps_forward":rounded(forward),"eps_prior":rounded(prior),
                                 "revision_eps":rounded(rtn(forward,prior)),
                                 "debt_equity":rounded(f.get("debt_to_equity")) if not f.get("stale") else None,
                                 "source_date":self.meta.get("ultima_actualizacion"),
                                 "quote":rounded(self.radar.get("latest",{}).get(t,{}).get("close")) if current and own else None}
            rows.append(base)
        return grouped_rank(rows)

    def backtest(self,last_month):
        # Señal en cierre mensual, ejecución al cierre del mes siguiente;
        # se mantiene un mes, sin usar precio/retorno de ejecución para elegir.
        months=sorted(d for d in self.monthly["SPY"] if d<=last_month)
        history=[]; weights={}; eq=bench=1.; peak=1.; draw=0.; bpeak=1.; bdraw=0.
        for i in range(12,len(months)-2):
            signal,entry,exit=months[i:i+3]
            if month_shift(signal,1)!=entry or month_shift(entry,1)!=exit: continue
            execution=self.snapshot(signal)
            picks=[r["ticker"] for r in execution if r["type"]=="Acción/ADR" and r["signal"]=="Candidato"][:10]
            # Si no se dispone de un precio futuro de salida, no se elimina
            # ex post: pérdida total conservadora. Si falta precio de entrada,
            # asignación queda efectivo (no se elige reemplazo mirando futuro).
            target={t:1/len(picks) for t in picks if positive(self.monthly[t].get(entry))} if picks else {}
            buys=sum(max(0,w-weights.get(t,0)) for t,w in target.items())
            sells=sum(max(0,w-target.get(t,0)) for t,w in weights.items())
            tc=COST*(buys+sells)
            growth=1-sum(target.values())
            drift={}
            missing=0
            for t,w in target.items():
                x,y=self.monthly[t].get(entry),self.monthly[t].get(exit)
                if not positive(y): missing+=1
                ratio=y/x if positive(y) else 0
                drift[t]=w*ratio; growth+=drift[t]
            net=(1-tc)*growth-1
            b=self.monthly["SPY"][exit]/self.monthly["SPY"][entry]-1
            if not history: b=(1-COST)* (1+b)-1
            eq*=1+net; bench*=1+b
            peak=max(peak,eq); bpeak=max(bpeak,bench)
            draw=min(draw,eq/peak-1); bdraw=min(bdraw,bench/bpeak-1)
            weights={t:w/growth for t,w in drift.items() if growth>0}
            history.append({"signal":signal.isoformat(),"entry":entry.isoformat(),"exit":exit.isoformat(),
                            "picks":picks,"invested":len(target),"missing_exit":missing,"cost_pct":rounded(100*tc),
                            "return":round(net*100,6),"spy":round(b*100,6),"equity":round(eq,5),"benchmark":round(bench,5)})
        return history

    def run(self):
        months=sorted(self.monthly["SPY"])
        # Cierre efectivo: si no se puede verificar la rueda diaria, no usar
        # un mes actual etiquetado con fecha fin futura.
        if not months: raise ValueError("SPY sin histórico mensual")
        stamp=asdate(self.meta["ultima_actualizacion"]) if self.meta.get("ultima_actualizacion") else dt.date.today()
        safe=month_shift(monthend(stamp),-1)
        complete=max((d for d in months if d<=safe),default=None)
        if complete is None: raise ValueError("SPY sin mes cerrado")
        day=self.daily_date if self.daily_date and self.daily_date>complete else complete
        current=day!=complete
        rows=self.snapshot(day,current,True)
        bt=self.backtest(complete)
        def summary(period):
            if not period: return None
            a=b=peak=bpeak=1.; dd=bdd=0.
            for r in period:
                a*=1+r["return"]/100; b*=1+r["spy"]/100
                peak=max(peak,a); bpeak=max(bpeak,b)
                dd=min(dd,a/peak-1); bdd=min(bdd,b/bpeak-1)
            n=len(period)
            return {"n":n,"first":period[0]["entry"],"last":period[-1]["exit"],"return":rounded(100*(a-1)),
                    "spy":rounded(100*(b-1)),"excess":rounded(100*(a-b)),"drawdown":rounded(dd*100),
                    "spy_drawdown":rounded(bdd*100),"beat_months":sum(r["return"]>r["spy"] for r in period),
                    "active_months":sum(r["invested"]>0 for r in period),
                    "missing_exit":sum(r["missing_exit"] for r in period),
                    "cagr":rounded(100*(a**(12/n)-1)),"spy_cagr":rounded(100*(b**(12/n)-1))}
        mid=len(bt)//2
        return {"version":VERSION,"date":day.isoformat(),"source_date":self.meta.get("ultima_actualizacion"),
                "daily":current,"universe":len(self.universe),"weights":WEIGHTS,"rows":rows,
                "backtest":{"cost_per_side_pct":COST*100,"top":10,"periods":bt,
                            "complete":summary(bt),"early":summary(bt[:mid]),"late":summary(bt[mid:])}}


def main():
    root=Path(__file__).resolve().parents[1]
    p=argparse.ArgumentParser()
    p.add_argument("--pub",type=Path,default=root/"public/data")
    p.add_argument("--universe",type=Path,default=root/"scripts/pipeline/doti_us.json")
    p.add_argument("--edgar-cache",type=Path,default=root/"data/edgar_cache")
    args=p.parse_args()
    u=read(args.universe)
    if not u: raise ValueError("falta universo BYMA")
    report=Quant(args.pub,u,args.edgar_cache).run()
    out=args.pub/"quant.json"
    temp=out.with_suffix(".tmp")
    temp.write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,separators=(",",":")),encoding="utf-8")
    temp.replace(out)
    print(f"Quant: {report['date']}, {len(report['rows'])}/{report['universe']} filas, "
          f"{sum(r['score'] is not None for r in report['rows'])} con score, "
          f"{len(report['backtest']['periods'])} períodos de backtest.")


if __name__=="__main__":
    main()
