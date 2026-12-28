"""Pruebas del modelo cuantitativo: datos faltantes, cutoff y comparabilidad."""
from datetime import date
import gzip
import json

from quant import (Fundamental, PRICE, CORE, balance_points, grouped_rank, percentile,
                   price_metrics, stat_prior, Quant, month_shift)


def test_percentile_ties():
    assert percentile(2, [1,2,2,3,4]) == 40
    assert percentile(1, [1,1,1,1,1]) == 50
    assert percentile(1, [1,2,3,4]) is None
    assert percentile(None,[1,2,3,4,5]) is None


def test_filings_and_balance_not_known_early(tmp_path):
    p=tmp_path/"balance.json.gz"
    end="2025-12-31"
    with gzip.open(p,"wt") as f:
        json.dump({"facts":{
            "us-gaap/StockholdersEquity":{"USD":[[None,end,100,"2026-01-30","10-K"]]},
            "us-gaap/LongTermDebtNoncurrent":{"USD":[[None,end,40,"2026-02-01","10-K"]]},
            "us-gaap/DebtCurrent":{"USD":[[None,end,10,"2026-02-02","10-K"]]},
            "us-gaap/CashAndCashEquivalentsAtCarryingValue":{"USD":[[None,end,20,"2026-02-11","10-K"]]},
        }},f)
    points=balance_points(p,"USD")
    assert points[-1]["filed"]==date(2026,2,11)
    d=Fundamental({"moneda":"USD","disponible":True,"frecuencia":"trimestral",
        "ttm":{"vigencia":{"rev_yoy":200},"rev_yoy":[[end,"2026-02-01",10],[end,"2026-03-01",999]]}},p)
    assert d.metrics(date(2026,2,5),False)[0].get("rev") is None
    assert d.metrics(date(2026,2,15),False)[0]["rev"]==10
    assert d.metrics(date(2026,2,15),False)[0].get("debt") is None
    assert d.metrics(date(2026,2,20),False)[0]["debt"]==30


def test_partial_month_is_not_historical_outcome():
    own=[100*(1.03**i) for i in range(25)]
    spy=[100*(1.01**i) for i in range(25)]
    _,n=stat_prior(own,spy,False)
    _,pn=stat_prior(own,spy,True)
    assert pn==n-1
    assert price_metrics([1]*12,[1]*12)[0]=={}


def test_score_separates_etf_and_missing():
    keys=[x[0] for defs in {**PRICE,**CORE}.values() for x in defs]
    rows=[]
    for i in range(10):
        rows.append({"ticker":str(i),"type":"Acción/ADR","financial":False,"sector":"S",
                     "industry":"I","metrics":{k:i*10+1 for k in keys}})
        rows.append({"ticker":"E"+str(i),"type":"ETF/vehículo","financial":False,
                     "sector":"ETF","industry":"ETF","metrics":{k:i*10+1 for k in keys}})
    rows.append({"ticker":"empty","type":"Acción/ADR","financial":False,
                 "sector":"S","industry":"I","metrics":{}})
    scored=grouped_rank(rows)
    missing=next(r for r in scored if r["ticker"]=="empty")
    assert missing["score"] is None and missing["signal"]=="Datos insuficientes"
    etf=next(r for r in scored if r["ticker"]=="E0")
    assert set(etf["factors"])==set(PRICE)
    assert len([r for r in scored if r["score"] is not None])==20
    assert all(0<=r["score"]<=100 for r in scored if r["score"] is not None)


def test_future_prices_not_used_to_choose_portfolio(tmp_path):
    q=object.__new__(Quant)
    start=date(2023,1,31)
    months=[month_shift(start,i) for i in range(16)]
    q.monthly={"SPY":{d:100+i for i,d in enumerate(months)},"A":{d:100+i*2 for i,d in enumerate(months)}}
    signal_dates=[]
    def snap(day):
        signal_dates.append(day)
        return [{"ticker":"A","type":"Acción/ADR","signal":"Candidato"}]
    q.snapshot=snap
    r=q.backtest(months[-1])
    assert len(r)==2
    assert r[0]["signal"]==months[12].isoformat()
    assert r[0]["entry"]==months[13].isoformat()
    assert r[0]["exit"]==months[14].isoformat()
    assert r[0]["cost_pct"]==.2
    assert signal_dates==months[12:14]
