"""Indicadores diarios sin anticipación. El puntaje se aplica en radar.mjs."""
import numpy as np
import pandas as pd

from comun import rsi_serie
from .tecnico import _calcular_macd, _calcular_smi


def ema_year(close, span):
    """EMA de cada cierre reiniciada al inicio de la ventana anual.

    Para E[t] = a*x[t] + (1-a)*E[t-1], cambiar la semilla de la rueda
    inicial i de E[i] a x[i] suma (x[i]-E[i])*(1-a)**(t-i) a E[t].
    """
    values = close.to_numpy(dtype=float)
    full = close.ewm(span=span, adjust=False).mean().to_numpy()
    end = np.arange(len(close))
    # Las señales se evalúan con las últimas 249 ruedas (~1 año de mercado).
    start = np.maximum(0, end - 248)
    result = full + (values[start] - full[start]) * (1 - 2/(span+1)) ** (end-start)
    result[:span-1] = np.nan
    return pd.Series(result, index=close.index)


def doti_series(bars):
    close, volume = bars["Close"], bars["Volume"]
    macd, signal = _calcular_macd(close)
    smi, trigger = _calcular_smi(bars["High"], bars["Low"], close)
    obv = (np.sign(close.diff()).fillna(0) * volume).cumsum()
    return pd.DataFrame({
        "ema200": ema_year(close, 200),
        "ema150": ema_year(close, 150),
        "sma30": close.rolling(30).mean(),
        "rsi": rsi_serie(close),
        "hist": macd - signal,
        "obvDelta": obv - obv.ewm(span=20, adjust=False).mean(),
        "smiDelta": smi - trigger,
        "support": bars["Low"].rolling(20).min(),
        "resistance": bars["High"].rolling(20).max(),
    }, index=bars.index)


def export_rows(hist, quoted=None):
    bars = hist[["Open", "Close", "Volume", "High", "Low"]].dropna().sort_index()
    bars = bars[(bars.Open > 0) & (bars.Close > 0) & (bars.Volume >= 0)
                & (bars.High >= bars.Low) & (bars.Low > 0)]
    quote = bars if quoted is None else quoted.reindex(bars.index)
    features = doti_series(quote)
    features["quote"] = quote.Close
    values = features.to_numpy(dtype=float)
    valid = np.isfinite(values).all(axis=1)
    return [[day.strftime("%Y-%m-%d"), float(o), float(c), int(v),
             values[i].tolist() if valid[i] else None]
            for i, (day, o, c, v) in enumerate(bars[["Open", "Close", "Volume"]].itertuples())]
