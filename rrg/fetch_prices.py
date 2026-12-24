#!/usr/bin/env python3
"""Refresh weekly closes for the US 50 Sector RRG page.

Run locally from this folder:
    python3 fetch_prices.py

Writes data/prices.json next to this script. GitHub Pages does not execute
this file; the published page only reads the committed JSON.
"""
import datetime as dt
import json
from pathlib import Path

import yfinance as yf

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "data" / "prices.json"
SYMS = (
    "SPY QQQ NVDA AMD AVGO TSM MU QCOM INTC SMCI AAPL MSFT GOOGL AMZN META ORCL "
    "CRM PLTR TSLA UBER GM F RIVN LCID NIO JPM BAC GS V MA PYPL COIN SOFI WMT "
    "COST NKE SBUX MCD NFLX DIS HD LLY UNH JNJ PFE ABBV MRK AMGN XOM CVX CAT BA GE LMT"
).split()

out, failed = {}, []
for s in SYMS:
    try:
        weekly = yf.Ticker(s).history(period="1y", interval="1wk", auto_adjust=False)
        if weekly.empty:
            raise RuntimeError("empty")
        out[s] = [
            {"date": i.strftime("%Y-%m-%d"), "close": round(float(c), 4)}
            for i, c in zip(weekly.index, weekly["Close"])
            if c == c
        ]
        print(s, len(out[s]), out[s][0]["date"], out[s][-1]["date"])
    except Exception as e:
        failed.append((s, str(e)))
        print("FAIL", s, e)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, separators=(",", ":")))
print("ok", len(out), "failed", failed, "wrote", OUT, "at", dt.datetime.now().isoformat(timespec="seconds"))
