"""Liquidez global, Fear & Greed de CoinMarketCap y precio objetivo estimado."""

import json

import pandas as pd
import pytest

from liquidez_global import (
    BANDAS, armar_salida, banda_de, distancias, penalidad_fondeo, phi, zscore,
)
from mercado_macro import clasificar_fear_greed, parsear_fear_greed_cmc
from targets_estimados import estimar, externos_necesarios


class TestLiquidez:
    def test_phi(self):
        assert phi(0) == pytest.approx(0.5)
        assert phi(1.96) == pytest.approx(0.975, abs=1e-3)
        assert phi(-8) < 1e-9

    @pytest.mark.parametrize("score,clave", [
        (0, "sequia"), (19.9, "sequia"), (20, "ajuste"), (39.9, "ajuste"), (40, "neutral"),
        (59.9, "neutral"), (60, "expansion"), (79.9, "expansion"), (80, "inundacion"), (100, "inundacion"),
    ])
    def test_bandas(self, score, clave):
        assert banda_de(score)[0] == clave

    def test_distancias_como_en_la_pantalla(self):
        # 10,6 -> al proximo regimen +9,4 y a Neutral +29,4 (captura de referencia)
        assert distancias(10.6) == (9.4, 29.4)
        assert distancias(50) == (10.0, 0.0)
        assert distancias(70)[1] == -10.0
        assert distancias(95)[0] is None

    def test_fondeo_solo_penaliza(self):
        assert penalidad_fondeo(-0.02, 1.5) == 0  # spread negativo y reservas holgadas: nada
        assert penalidad_fondeo(0.05, 0) == pytest.approx(0.5)
        assert penalidad_fondeo(0.0, -2) == pytest.approx(1.0)
        assert penalidad_fondeo(1.0, None) == pytest.approx(1.5)  # tope de 3 * 0.5
        assert penalidad_fondeo(None, None) == 0

    def test_zscore_rolling(self):
        s = pd.Series(range(200), dtype=float)
        z = zscore(s, ventana=156, minimo=104)
        assert z.iloc[:103].isna().all()
        assert z.iloc[-1] > 1.5  # tendencia creciente: por encima de su media

    def _crudas(self, semanas=260, liquidez_sube=True):
        idx = pd.date_range("2021-01-06", periods=semanas, freq="W-WED")
        base = pd.Series(range(semanas), index=idx, dtype=float)
        rng = pd.Series([(-1) ** i for i in range(semanas)], index=idx, dtype=float)
        sube = base if liquidez_sube else -base
        d = lambda s: s.copy()  # noqa: E731
        return {
            "walcl": 7e6 + sube * 1e4 + rng * 1e3, "tga": 5e5 + rng * 1e4, "rrp": pd.Series(100.0, index=idx) + rng,
            "reservas": 3e6 + rng * 1e4, "sofr": pd.Series(4.1, index=idx), "iorb": pd.Series(4.15, index=idx),
            "stlfsi": rng * 0.1, "nfci": rng * 0.1, "hy": 3 + rng * 0.1, "vix": 15 + rng,
            "dolar": 120 - sube * 0.05 + rng * 0.3, "bce": 6e6 + sube * 1e3 + rng, "boj": 6e6 + rng,
            "eurusd": pd.Series(1.08, index=idx), "usdjpy": pd.Series(150.0, index=idx),
        }

    def test_salida_completa_y_coherente(self):
        out = armar_salida(self._crudas(), pd.Timestamp("2026-12-17", tz="UTC"))
        assert 0 <= out["score"] <= 100
        assert out["regimen"]["clave"] == banda_de(out["score"])[0]
        assert out["fondeo_pts"] <= 0  # el fondeo nunca suma
        assert out["sin_fondeo"] >= out["score"]
        assert len(out["historial"]) > 50 and all(0 <= h["p"] <= 100 for h in out["historial"])
        assert {c["clave"] for c in out["componentes"]["liquidez"]} == {"liq_neta", "impulso", "dolar", "g3"}
        json.dumps(out, allow_nan=False)  # sin NaN: el frontend no lo tolera

    def test_mas_liquidez_da_mas_puntaje(self):
        ahora = pd.Timestamp("2026-12-17", tz="UTC")
        sube = armar_salida(self._crudas(liquidez_sube=True), ahora)["z_liquidez"]
        baja = armar_salida(self._crudas(liquidez_sube=False), ahora)["z_liquidez"]
        assert sube > baja

    def test_sin_series_suficientes_no_publica(self):
        crudas = {k: None for k in self._crudas()}
        assert armar_salida(crudas, pd.Timestamp("2026-12-17", tz="UTC")) is None

    def test_una_serie_faltante_no_rompe(self):
        crudas = self._crudas()
        crudas["boj"] = None
        out = armar_salida(crudas, pd.Timestamp("2026-12-17", tz="UTC"))
        assert out is not None
        assert "g3" not in {c["clave"] for c in out["componentes"]["liquidez"]}

    def test_bandas_cubren_0_100_sin_huecos(self):
        assert BANDAS[0][2] == 0 and BANDAS[-1][3] == 100
        assert all(a[3] == b[2] for a, b in zip(BANDAS, BANDAS[1:]))


HTML_CMC = (
    '<html><script id="__NEXT_DATA__" type="application/json">'
    + json.dumps({"props": {"pageProps": {"x": [{"fearGreedIndexData": {"currentIndex": {
        "score": 5, "name": "Extreme fear", "updateTime": "2026-12-17T14:38:10.030Z"}}}]}}})
    + "</script></html>"
)


class TestFearGreedCmc:
    def test_parsea_el_valor_de_la_pagina(self):
        r = parsear_fear_greed_cmc(HTML_CMC)
        assert r == {"valor": 5, "clasificacion": "Extreme fear", "actualizado": "2026-12-17T14:38:10.030Z"}

    def test_pagina_sin_el_dato(self):
        assert parsear_fear_greed_cmc("<html>nada</html>") is None
        assert parsear_fear_greed_cmc('<script id="__NEXT_DATA__">{no es json}</script>') is None

    @pytest.mark.parametrize("v,c", [(0, "Extreme fear"), (19, "Extreme fear"), (20, "Fear"), (50, "Neutral"),
                                     (65, "Greed"), (80, "Extreme greed"), (100, "Extreme greed")])
    def test_clasificacion(self, v, c):
        assert clasificar_fear_greed(v) == c


def fila(t, up=None, holdings=None):
    return {"ticker": t, "target_mean_price": None if up is None else 100.0, "upside_pct": up, "holdings": holdings}


class TestTargetsEstimados:
    def test_cedear_hereda_el_upside_del_subyacente(self):
        fund = [fila("BRK-B", 10.0), fila("BRKB.BA")]
        r = estimar(fund, {"BRKB.BA": 40000.0, "BRK-B": 500.0})
        assert r["BRKB.BA"]["fuente"] == "subyacente" and r["BRKB.BA"]["base"] == "BRK-B"
        assert r["BRKB.BA"]["upside_pct"] == 10.0 and r["BRKB.BA"]["target"] == 44000.0

    def test_etf_promedio_ponderado_por_peso(self):
        hold = [{"ticker": "A", "peso_pct": 30}, {"ticker": "B", "peso_pct": 10}, {"ticker": "Z", "peso_pct": 20}]
        r = estimar([fila("A", 20.0), fila("B", 0.0), fila("ETF", None, hold)], {"ETF": 100.0})
        assert r["ETF"]["upside_pct"] == 15.0  # (30*20 + 10*0) / 40; Z sin consenso no cuenta
        assert r["ETF"]["cobertura_pct"] == 40.0 and r["ETF"]["target"] == 115.0

    def test_etf_con_poca_cobertura_no_se_estima(self):
        hold = [{"ticker": "A", "peso_pct": 5}, {"ticker": "Z", "peso_pct": 60}]
        assert "ETF" not in estimar([fila("A", 20.0), fila("ETF", None, hold)], {"ETF": 100.0})

    def test_nunca_pisa_un_target_real(self):
        hold = [{"ticker": "A", "peso_pct": 50}]
        r = estimar([fila("A", 20.0), fila("X", 5.0, hold)], {"X": 10.0, "A": 10.0})
        assert "X" not in r and "A" not in r

    def test_sin_precio_o_sin_fuente_no_inventa(self):
        assert estimar([fila("ETF", None, None)], {"ETF": 10.0}) == {}
        assert estimar([fila("BRKB.BA")], {"BRKB.BA": 10.0}, {}) == {}

    def test_usa_upside_traido_aparte(self):
        r = estimar([fila("BRKB.BA")], {"BRKB.BA": 100.0}, {"BRK-B": 20.0})
        assert r["BRKB.BA"]["target"] == 120.0

    def test_externos_necesarios(self):
        hold = [{"ticker": "TSM", "peso_pct": 9}, {"ticker": "CHICO", "peso_pct": 0.5}, {"ticker": "A", "peso_pct": 9}]
        pedir = externos_necesarios([fila("A", 5.0), fila("EEM", None, hold), fila("BRKB.BA")])
        assert "TSM" in pedir and "BRK-B" in pedir and "A" not in pedir and "CHICO" not in pedir
