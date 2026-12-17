"""Precio objetivo estimado para los activos que no tienen uno de analistas
-> public/data/price_targets.json

Yahoo solo trae el precio objetivo de consenso (targetMeanPrice) de acciones
con cobertura: los ETFs y muchos tickers locales (.BA) no lo tienen. Para
esos se estima, siempre marcado como estimado en la app (no es un dato de
analistas sobre ese activo):

  - Con subyacente (CEDEAR / ADR de una empresa que si tiene consenso): se
    traslada el upside del subyacente. target = precio * (1 + upside), asi
    no hace falta conocer el ratio del CEDEAR ni el tipo de cambio.
  - ETF con holdings: promedio ponderado por peso del upside de las
    posiciones con consenso (solo las top-10 que publica Yahoo). Se pide
    una cobertura minima del peso para no inferir de 2 posiciones sueltas.
  - Sin ninguna de las dos (ETFs de materias primas / cripto, locales sin
    ADR): sin objetivo, no se inventa uno.

Solo toca tickers sin target propio: nunca pisa un consenso real.

Uso:
    python scripts/targets_estimados.py [--out CARPETA] [--sin-red]
"""

import argparse
from datetime import datetime
from pathlib import Path

from comun import DIR_DATOS_PUBLICOS, TZ, escribir_json, leer_json, num

COBERTURA_MIN_PCT = 25.0  # peso minimo de holdings con consenso para estimar un ETF
MAX_DESCARGAS = 60  # tope de tickers extra pedidos a Yahoo por corrida

# CEDEAR / accion local -> ticker del subyacente (o ADR) con consenso en EEUU.
# El ticker local va sin sufijo .BA. Solo pares seguros: si dudo, no va.
SUBYACENTE = {
    "BRKB": "BRK-B", "BBV": "BBVA", "KOFM": "KOF", "NOKA": "NOK", "NSAN": "NSANY",
    "ORAN": "ORAN", "PKS": "PKX", "TXR": "TX", "XROX": "XRX",
    "IRSA": "IRS", "CRES": "CRESY", "TECO2": "TEO",
}


def _filas(d):
    return d if isinstance(d, list) else (d or {}).get("acciones", [])


def _upside(fila):
    """Upside en % del consenso de una fila de fundamentales, o None."""
    if fila.get("target_mean_price") is None:
        return None
    up = fila.get("upside_pct")
    return float(up) if up is not None else None


def estimar(fundamentales, precios, extra_upside=None):
    """Devuelve {ticker: {...}} solo para los tickers sin target propio.

    fundamentales: filas de fundamentales.json; precios: {ticker: precio};
    extra_upside: {ticker_externo: upside_pct} de tickers que no estan en el
    universo (subyacentes / holdings traidos aparte)."""
    extra_upside = extra_upside or {}
    por_ticker = {f["ticker"]: f for f in fundamentales}
    upside_de = {t: u for t, f in por_ticker.items() if (u := _upside(f)) is not None}
    upside_de.update({t: u for t, u in extra_upside.items() if u is not None})

    salida = {}
    for f in fundamentales:
        t = f["ticker"]
        if f.get("target_mean_price") is not None:
            continue
        precio = precios.get(t)
        if not precio:
            continue
        est = None
        base = SUBYACENTE.get(t[:-3] if t.endswith(".BA") else t)
        if base and base in upside_de and base != t:
            est = {"upside_pct": upside_de[base], "fuente": "subyacente", "base": base}
        elif f.get("holdings"):
            pesos = [(h["ticker"], float(h.get("peso_pct") or 0)) for h in f["holdings"]]
            con = [(tk, w, upside_de[tk]) for tk, w in pesos if tk in upside_de and w > 0]
            cobertura = sum(w for _, w, _ in con)
            if con and cobertura >= COBERTURA_MIN_PCT:
                up = sum(w * u for _, w, u in con) / cobertura
                est = {
                    "upside_pct": up, "fuente": "holdings",
                    "cobertura_pct": cobertura, "n_holdings": len(con),
                }
        if est is None:
            continue
        up = est["upside_pct"]
        est["upside_pct"] = num(up, 2)
        est["target"] = num(precio * (1 + up / 100), 2)
        if "cobertura_pct" in est:
            est["cobertura_pct"] = num(est["cobertura_pct"], 1)
        salida[t] = est
    return salida


def externos_necesarios(fundamentales):
    """Tickers que el estimador va a querer y no estan en el universo con
    consenso: subyacentes de CEDEARs y holdings de ETFs sin target propio."""
    con_up = {f["ticker"] for f in fundamentales if _upside(f) is not None}
    pedir = []
    for f in fundamentales:
        if f.get("target_mean_price") is not None:
            continue
        t = f["ticker"]
        base = SUBYACENTE.get(t[:-3] if t.endswith(".BA") else t)
        if base and base not in con_up:
            pedir.append(base)
        for h in f.get("holdings") or []:
            if h["ticker"] not in con_up and (h.get("peso_pct") or 0) >= 1.5:
                pedir.append(h["ticker"])
    return list(dict.fromkeys(pedir))[:MAX_DESCARGAS]


def descargar_upside(tickers):
    """upside % del consenso para tickers fuera del universo (yfinance, mejor
    esfuerzo: los que fallen se ignoran)."""
    import yfinance as yf

    out = {}
    for t in tickers:
        try:
            info = yf.Ticker(t).info
            obj = info.get("targetMeanPrice")
            px = info.get("currentPrice") or info.get("regularMarketPrice")
            if obj and px:
                out[t] = (obj / px - 1) * 100
        except Exception:  # noqa: BLE001
            continue
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description="Precio objetivo estimado -> price_targets.json")
    ap.add_argument("--out", type=Path, default=DIR_DATOS_PUBLICOS)
    ap.add_argument("--sin-red", action="store_true", help="no pedir tickers fuera del universo a Yahoo")
    args = ap.parse_args(argv)

    fund = _filas(leer_json(args.out / "fundamentales.json", []))
    medias = _filas(leer_json(args.out / "medias.json", []))
    if not fund:
        print("  ! Sin fundamentales.json: no se estiman precios objetivo.")
        return 1
    precios = {m["ticker"]: m.get("precio") for m in medias}
    extra = {} if args.sin_red else descargar_upside(externos_necesarios(fund))
    items = estimar(fund, precios, extra)
    print(f"  Precios objetivo estimados: {len(items)} tickers ({len(extra)} subyacentes/holdings traidos aparte)")
    salida = {"actualizado": datetime.now(TZ).isoformat(), "items": items}
    if not escribir_json(args.out / "price_targets.json", salida, ignorar_claves=("actualizado",)):
        print("price_targets.json sin cambios.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
