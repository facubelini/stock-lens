import numpy as np
import pandas as pd
from pipeline.doti import export_rows


def test_doti_sin_datos_futuros():
    n = 360
    c = 100 + np.arange(n) / 10 + np.sin(np.arange(n))
    frame = pd.DataFrame(dict(Open=c, Close=c, High=c+1, Low=c-1, Volume=np.arange(n)+10),
                         index=pd.date_range("2024-01-01", periods=n))
    rows = export_rows(frame)
    assert rows[198][4] is None
    assert len(rows[199][4]) == 10
    assert rows[:300] == export_rows(frame.iloc[:300])
    assert rows[-1][4][-3] == frame.Low.tail(20).min()
    assert rows[-1][4][-2] == frame.High.tail(20).max()
    separate = export_rows(frame, frame * 2)
    assert separate[-1][2] == frame.Close.iloc[-1]
    assert separate[-1][4][-1] == 2 * frame.Close.iloc[-1]


def test_ema_ventana_anual():
    from pipeline.doti import ema_year
    close = pd.Series(50 + np.sin(np.arange(620)/10) + np.arange(620)/20)
    for span in (150, 200):
        values = ema_year(close, span)
        for i in (200, 248, 249, 400, 619):
            expected = close.iloc[max(0, i-248):i+1].ewm(span=span, adjust=False).mean().iloc[-1]
            assert np.isclose(values.iloc[i], expected, atol=1e-10, rtol=0)
