"""Nivel de liquidez global -> public/data/liquidez_global.json

Puntaje 0-100 = 100 * Phi( z_Liquidez - z_Estres - Fondeo ), con Phi la
normal estandar acumulada. Todo sale de series de FRED (endpoint publico de
descarga de graficos, sin API key) y se mide contra los ultimos 3 años
(156 semanas) de la propia serie: un z-score de 0 es "lo normal de los
ultimos 3 años", +1 es una desviacion mas holgado.

  Liquidez (promedio de 4 z-scores, mas alto = mas liquidez)
    - Liquidez neta de la Fed: activos (WALCL) - cuenta del Tesoro (WTREGEN)
      - reverse repo (RRPONTSYD)                                      [nivel]
    - Impulso: cambio de esa liquidez neta en 13 semanas
    - Dolar amplio (DTWEXBGS), invertido: un dolar debil afloja las
      condiciones financieras globales
    - Balances de Fed + BCE + BoJ en USD, cambio en 13 semanas
  Estres (promedio de 4 z-scores, mas alto = mas estres)
    - STLFSI4 (St. Louis), NFCI (Chicago), spread high yield (BAML), VIX
  Fondeo (solo penaliza, nunca suma)
    - SOFR - IORB por encima de 0 (el mercado paga mas que la Fed por la
      plata de un dia = reservas escasas) y falta de colchon de reservas
      (z-score de reservas bancarias WRESBAL por debajo de 0).

Regimenes: Inundacion >80, Expansion 60-80, Neutral 40-60, Ajuste 20-40,
Sequia <20.

Si una serie no baja, ese componente se descarta y el promedio se hace con
los demas; si quedan menos de la mitad no se pisa el archivo anterior.

Uso:
    python scripts/liquidez_global.py [--out CARPETA]
"""

import argparse
import io
import math
from datetime import datetime
from pathlib import Path

import pandas as pd
import requests

from comun import DIR_DATOS_PUBLICOS, TZ, escribir_json, leer_json

VENTANA_SEM = 156  # 3 años de semanas
MIN_SEM = 104  # minimo de historia para calcular un z-score
HISTORIAL_SEM = 156  # semanas de puntaje que se publican
BANDAS = [  # (clave, etiqueta, desde, hasta)
    ("sequia", "Sequía", 0, 20),
    ("ajuste", "Ajuste", 20, 40),
    ("neutral", "Neutral", 40, 60),
    ("expansion", "Expansión", 60, 80),
    ("inundacion", "Inundación", 80, 100),
]
ESCALA_SPREAD_PP = 0.05  # 5 puntos basicos de SOFR sobre IORB = 1 unidad de penalidad
TOPE_SPREAD = 3.0

FRED = {
    "walcl": "WALCL", "tga": "WTREGEN", "rrp": "RRPONTSYD", "reservas": "WRESBAL",
    "sofr": "SOFR", "iorb": "IORB", "stlfsi": "STLFSI4", "nfci": "NFCI",
    "hy": "BAMLH0A0HYM2", "vix": "VIXCLS", "dolar": "DTWEXBGS",
    "bce": "ECBASSETSW", "boj": "JPNASSETS", "eurusd": "DEXUSEU", "usdjpy": "DEXJPUS",
}


def phi(x):
    """Normal estandar acumulada."""
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def banda_de(score):
    for clave, etiqueta, desde, hasta in BANDAS:
        if score < hasta or hasta == 100:
            return clave, etiqueta
    return BANDAS[-1][0], BANDAS[-1][1]


def distancias(score):
    """(pts al proximo regimen hacia arriba | None si ya es el mas alto,
    pts firmados para llegar a la banda Neutral)."""
    sig = next((d for _, _, d, h in BANDAS if d > score), None)
    al_proximo = None if sig is None else round(sig - score, 1)
    if score < 40:
        a_neutral = 40 - score
    elif score > 60:
        a_neutral = 60 - score
    else:
        a_neutral = 0.0
    return al_proximo, round(a_neutral, 1)


def zscore(serie, ventana=VENTANA_SEM, minimo=MIN_SEM):
    """z-score rolling (media y desvio de la ventana, incluido el dato actual)."""
    media = serie.rolling(ventana, min_periods=minimo).mean()
    desvio = serie.rolling(ventana, min_periods=minimo).std()
    return (serie - media) / desvio.where(desvio > 0)


def penalidad_fondeo(sofr_menos_iorb, z_reservas):
    """Penalidad >= 0 (en unidades de z). Dos partes, promediadas:
    spread SOFR-IORB sobre 0 (cada 5 pb = 1, tope 3) y faltante de colchon
    de reservas (-z cuando el z de reservas es negativo)."""
    a = min(max(sofr_menos_iorb, 0.0) / ESCALA_SPREAD_PP, TOPE_SPREAD) if sofr_menos_iorb is not None else 0.0
    b = max(0.0, -z_reservas) if z_reservas is not None else 0.0
    return 0.5 * a + 0.5 * b


def _descargar(serie_id, desde="2018-01-01"):
    try:
        r = requests.get(
            f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={serie_id}&cosd={desde}", timeout=30
        )
        r.raise_for_status()
        df = pd.read_csv(io.StringIO(r.text))
        df.columns = ["fecha", "valor"]
        df["fecha"] = pd.to_datetime(df["fecha"])
        df["valor"] = pd.to_numeric(df["valor"], errors="coerce")
        s = df.dropna().set_index("fecha")["valor"]
        return s if not s.empty else None
    except Exception:  # noqa: BLE001
        return None


def descargar_todo():
    return {k: _descargar(v) for k, v in FRED.items()}


def _semanal(serie, hasta=None):
    """A frecuencia semanal (miercoles, como el H.4.1 de la Fed), arrastrando
    el ultimo dato conocido. 'hasta' extiende todas las series al mismo final:
    sin eso las que publican menos seguido (ej. la Fed, los miercoles) quedan
    mas cortas que las diarias y el ultimo punto sale incompleto."""
    sem = serie.resample("W-WED").last()
    if hasta is not None and sem.index[-1] < hasta:
        sem = sem.reindex(pd.date_range(sem.index[0], hasta, freq="W-WED"))
    return sem.ffill()


def calcular_series(crudas):
    """Series semanales de componentes, z-scores y puntaje.
    Devuelve (componentes, historial_score, ultimo) o None si no alcanza."""
    ultimas = [v.index[-1] for v in crudas.values() if v is not None]
    if not ultimas:
        return None
    # Semana de cierre comun: la del dato mas reciente de las series que se
    # publican seguido (las mensuales, como BoJ, se arrastran).
    hasta = pd.Timestamp(max(ultimas)).to_period("W-WED").end_time.normalize()
    s = {k: (_semanal(v, hasta) if v is not None else None) for k, v in crudas.items()}

    def disp(*claves):
        return all(s.get(c) is not None for c in claves)

    liq = {}  # nombre -> (serie en unidades legibles, z, unidad, descripcion)
    liquidez_neta = None
    if disp("walcl", "tga", "rrp"):
        liquidez_neta = s["walcl"] / 1e3 - s["tga"] / 1e3 - s["rrp"]  # miles de millones USD
        liq["liq_neta"] = (liquidez_neta, zscore(liquidez_neta), "USD mil M",
                           "Liquidez neta de la Fed: activos − cuenta del Tesoro − reverse repo (nivel)")
        imp = liquidez_neta.diff(13)
        liq["impulso"] = (imp, zscore(imp), "USD mil M",
                          "Impulso: cambio de la liquidez neta en 13 semanas")
    if disp("dolar"):
        d = s["dolar"]
        liq["dolar"] = (d, -zscore(d), "índice",
                        "Dólar amplio (invertido: dólar débil = más liquidez global)")
    if disp("walcl", "bce", "boj", "eurusd", "usdjpy"):
        g3 = s["walcl"] / 1e3 + s["bce"] / 1e3 * s["eurusd"] + s["boj"] / 10.0 / s["usdjpy"]
        liq["g3"] = (g3, zscore(g3.diff(13)), "USD mil M",
                     "Balances de Fed + BCE + BoJ en USD, cambio en 13 semanas")

    est = {}
    for clave, nombre, desc in [
        ("stlfsi", "STLFSI4", "Índice de estrés financiero de St. Louis"),
        ("nfci", "NFCI", "Condiciones financieras de Chicago (más alto = más ajustadas)"),
        ("hy", "HY OAS", "Spread de bonos high yield sobre el Tesoro (%)"),
        ("vix", "VIX", "Volatilidad implícita del S&P 500"),
    ]:
        if disp(clave):
            est[clave] = (s[clave], zscore(s[clave]), nombre, desc)

    if len(liq) < 2 or len(est) < 2:
        return None

    z_liq = pd.concat([v[1] for v in liq.values()], axis=1, sort=True).mean(axis=1, skipna=True)
    z_est = pd.concat([v[1] for v in est.values()], axis=1, sort=True).mean(axis=1, skipna=True)

    z_res = zscore(s["reservas"]) if disp("reservas") else None
    spread = (s["sofr"] - s["iorb"]).rolling(4, min_periods=1).mean() if disp("sofr", "iorb") else None

    base = (z_liq - z_est).dropna()
    puntaje, puntaje_sin, fondeo = {}, {}, {}
    for f in base.index:
        sp = float(spread.get(f)) if spread is not None and pd.notna(spread.get(f)) else None
        zr = float(z_res.get(f)) if z_res is not None and pd.notna(z_res.get(f)) else None
        pen = penalidad_fondeo(sp, zr)
        puntaje[f] = 100 * phi(base[f] - pen)
        puntaje_sin[f] = 100 * phi(base[f])
        fondeo[f] = pen
    if not puntaje:
        return None
    puntaje = pd.Series(puntaje)
    ultimo = puntaje.index[-1]
    detalle = {
        "fecha": ultimo,
        "score": float(puntaje.iloc[-1]),
        "score_sin_fondeo": float(puntaje_sin[ultimo]),
        "z_liquidez": float(z_liq[ultimo]),
        "z_estres": float(z_est[ultimo]),
        "penalidad_fondeo": float(fondeo[ultimo]),
        "spread_sofr_iorb": float(spread[ultimo]) if spread is not None and pd.notna(spread.get(ultimo)) else None,
        "z_reservas": float(z_res[ultimo]) if z_res is not None and pd.notna(z_res.get(ultimo)) else None,
    }
    return liq, est, z_res, s, puntaje, detalle


def _r(x, n=2):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), n)


def armar_salida(crudas, ahora):
    calc = calcular_series(crudas)
    if calc is None:
        return None
    liq, est, z_res, s, puntaje, d = calc
    f = d["fecha"]
    score = round(d["score"], 1)
    clave, etiqueta = banda_de(score)
    al_proximo, a_neutral = distancias(score)

    def fila_liq(clave_c, v):
        serie, z, unidad, desc = v
        return {"clave": clave_c, "descripcion": desc, "valor": _r(serie.get(f), 1), "unidad": unidad, "z": _r(z.get(f))}

    def fila_est(clave_c, v):
        serie, z, nombre, desc = v
        return {"clave": clave_c, "nombre": nombre, "descripcion": desc, "valor": _r(serie.get(f), 2), "z": _r(z.get(f))}

    fondeo = []
    if d["spread_sofr_iorb"] is not None:
        fondeo.append({
            "clave": "spread", "descripcion": "SOFR − IORB (pp, promedio 4 semanas); penaliza solo si es mayor a 0",
            "valor": _r(d["spread_sofr_iorb"], 3),
            "penalidad": _r(0.5 * min(max(d["spread_sofr_iorb"], 0) / ESCALA_SPREAD_PP, TOPE_SPREAD), 2),
        })
    if d["z_reservas"] is not None:
        fondeo.append({
            "clave": "reservas", "descripcion": "Reservas bancarias en la Fed (mil M USD); penaliza solo si su z-score es negativo",
            "valor": _r(s["reservas"].get(f) / 1e3, 0), "z": _r(d["z_reservas"]),
            "penalidad": _r(0.5 * max(0.0, -d["z_reservas"]), 2),
        })

    hist = puntaje.iloc[-HISTORIAL_SEM:]
    # La ultima semana (cierra un miercoles) puede estar a medias: se etiqueta
    # con la fecha del dato mas reciente, no con un miercoles futuro.
    ultima_fecha = min(f, max(v.index[-1] for v in crudas.values() if v is not None)).strftime("%Y-%m-%d")
    return {
        "actualizado": ahora.isoformat(),
        "fecha_dato": ultima_fecha,
        "score": score,
        "regimen": {"clave": clave, "etiqueta": etiqueta},
        "al_proximo": al_proximo,
        "a_neutral": a_neutral,
        "sin_fondeo": round(d["score_sin_fondeo"], 1),
        "fondeo_pts": round(d["score"] - d["score_sin_fondeo"], 1),
        "z_liquidez": _r(d["z_liquidez"]),
        "z_estres": _r(d["z_estres"]),
        "penalidad_fondeo": _r(d["penalidad_fondeo"]),
        "bandas": [{"clave": c, "etiqueta": e, "desde": a, "hasta": b} for c, e, a, b in BANDAS],
        "componentes": {
            "liquidez": [fila_liq(k, v) for k, v in liq.items()],
            "estres": [fila_est(k, v) for k, v in est.items()],
            "fondeo": fondeo,
        },
        "historial": [
            {"f": (ultima_fecha if i == hist.index[-1] else i.strftime("%Y-%m-%d")), "p": round(float(v), 1)}
            for i, v in hist.items()
        ],
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="Nivel de liquidez global -> liquidez_global.json")
    ap.add_argument("--out", type=Path, default=DIR_DATOS_PUBLICOS)
    args = ap.parse_args(argv)
    ruta = args.out / "liquidez_global.json"
    salida = armar_salida(descargar_todo(), datetime.now(TZ))
    if salida is None:
        print("  ! Liquidez global: faltan series de FRED, se conserva el archivo anterior.")
        return 1
    previo = leer_json(ruta, None)
    print(f"  Liquidez global: {salida['score']} ({salida['regimen']['etiqueta']}), dato del {salida['fecha_dato']}")
    if previo is not None and not escribir_json(ruta, salida, ignorar_claves=("actualizado",)):
        print("liquidez_global.json sin cambios.")
    elif previo is None:
        escribir_json(ruta, salida)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
