#!/usr/bin/env python3
"""Refresh tools/data daily OHLCV used by tools/quantraise.html.

GitHub Pages cannot run the Expected Price Ruby server. The page reads the
same-origin JSON files written here. Each weekly refresh must:

1. Update every symbol listed in tools/data/index.json.
2. Keep the existing JSON shape:
   {"symbol","source","asOf","rows":[{"date","timestamp","year","month","day","mmdd","open","high","low","close","volume"}, ...]}
3. Write Yahoo Finance daily bars (range=25y, interval=1d), including volume.
4. Keep index.json filenames: ^HSI -> _HSI.json, other symbols -> SYMBOL.json.

Usage:
  python3 tools/refresh_quantraise_ohlc.py
  python3 tools/refresh_quantraise_ohlc.py BAC SPY 0700.HK
"""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http.cookiejar import CookieJar
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "tools" / "data"
INDEX_PATH = DATA_DIR / "index.json"
USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"

# Uploaded Expected Price catalog, plus BAC from the previous 波幅表 page.
CATALOG_SYMBOLS = [
    "0001.HK", "0002.HK", "0003.HK", "0005.HK", "0006.HK", "0011.HK", "0012.HK", "0016.HK",
    "0020.HK", "0027.HK", "0066.HK", "0175.HK", "0241.HK", "0267.HK", "0285.HK", "0288.HK",
    "0300.HK", "0384.HK", "0386.HK", "0388.HK", "0700.HK", "0857.HK", "0883.HK", "0939.HK",
    "0941.HK", "0981.HK", "1024.HK", "1211.HK", "1299.HK", "1398.HK", "1810.HK", "1928.HK",
    "2015.HK", "2020.HK", "2269.HK", "2318.HK", "2388.HK", "2628.HK", "2800.HK", "3033.HK",
    "3690.HK", "3968.HK", "3988.HK", "9618.HK", "9626.HK", "9868.HK", "9888.HK", "9961.HK",
    "9988.HK", "9992.HK", "9999.HK",
    "NVDA", "AAPL", "MSFT", "AMZN", "META", "GOOGL", "TSLA", "AVGO", "AMD", "MU", "INTC",
    "TSM", "ASML", "QCOM", "ARM", "SMCI", "MRVL", "PLTR", "NFLX", "ORCL", "CRM", "PANW",
    "CRWD", "DELL", "MSTR", "COIN", "UBER", "SHOP", "DIS", "JPM", "GS", "BRK-B", "BAC",
    "LLY", "UNH", "XOM", "WMT", "COST", "BABA", "PDD",
    "^HSI", "^HSCE", "^GSPC", "^NDX", "^DJI", "^VIX", "SPY", "QQQ", "IWM", "DIA", "TQQQ",
    "SOXL", "TLT", "GLD", "GC=F", "BTC-USD", "ETH-USD",
]


def baked_filename(symbol: str) -> str:
    return symbol.replace("^", "_") + ".json"


def http_get(opener: urllib.request.OpenerDirector, url: str, timeout: int = 25) -> tuple[int, bytes, dict]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "identity"})
    try:
        with opener.open(req, timeout=timeout) as resp:
            return resp.status, resp.read(), dict(resp.headers)
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read() if exc.fp else b"", dict(exc.headers or {})


def refresh_session(opener: urllib.request.OpenerDirector) -> str:
    http_get(opener, "https://fc.yahoo.com", timeout=12)
    status, body, _ = http_get(opener, "https://query1.finance.yahoo.com/v1/test/getcrumb", timeout=12)
    if status == 200:
        crumb = body.decode("utf-8", "replace").strip()
        if crumb and "<" not in crumb:
            return crumb
    return ""


def fetch_chart(opener: urllib.request.OpenerDirector, symbol: str, crumb: str) -> dict:
    encoded = urllib.parse.quote(symbol, safe="")
    attempts = []
    if crumb:
        q = urllib.parse.quote(crumb, safe="")
        attempts.append(f"https://query2.finance.yahoo.com/v8/finance/chart/{encoded}?range=25y&interval=1d&crumb={q}")
        attempts.append(f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?range=25y&interval=1d&crumb={q}")
    attempts.append(f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?range=25y&interval=1d")
    attempts.append(f"https://query2.finance.yahoo.com/v8/finance/chart/{encoded}?range=25y&interval=1d")

    last_err = "unknown"
    for i, url in enumerate(attempts):
        if i:
            time.sleep(0.35)
        status, body, _ = http_get(opener, url)
        if status == 200:
            return json.loads(body.decode("utf-8"))
        last_err = f"HTTP {status}"
        if status in (401, 403):
            crumb = refresh_session(opener)
    raise RuntimeError(f"{symbol}: {last_err}")


def chart_to_rows(symbol: str, payload: dict) -> tuple[dict, list[dict]]:
    chart = payload.get("chart") or {}
    if chart.get("error"):
        err = chart["error"]
        raise RuntimeError(f"{symbol}: {err.get('description') or err.get('code') or 'Yahoo error'}")
    result = (chart.get("result") or [None])[0]
    if not result:
        raise RuntimeError(f"{symbol}: no chart result")

    meta = result.get("meta") or {}
    gmtoffset = int(meta.get("gmtoffset") or 0)
    timestamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    opens = quote.get("open") or []
    highs = quote.get("high") or []
    lows = quote.get("low") or []
    closes = quote.get("close") or []
    volumes = quote.get("volume") or []

    by_date: dict[str, dict] = {}
    for i, ts in enumerate(timestamps):
        if ts is None:
            continue
        o = opens[i] if i < len(opens) else None
        h = highs[i] if i < len(highs) else None
        l = lows[i] if i < len(lows) else None
        c = closes[i] if i < len(closes) else None
        if o is None or h is None or l is None or c is None:
            continue
        if o <= 0 or h <= 0 or l <= 0 or c <= 0:
            continue
        dt = datetime.fromtimestamp(int(ts) + gmtoffset, tz=timezone.utc)
        date_str = dt.strftime("%Y-%m-%d")
        vol = volumes[i] if i < len(volumes) and volumes[i] is not None else 0
        by_date[date_str] = {
            "date": date_str,
            "timestamp": int(datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc).timestamp() * 1000),
            "year": dt.year,
            "month": dt.month,
            "day": dt.day,
            "mmdd": dt.strftime("%m-%d"),
            "open": round(float(o), 6),
            "high": round(float(h), 6),
            "low": round(float(l), 6),
            "close": round(float(c), 6),
            "volume": int(vol),
        }

    rows = [by_date[k] for k in sorted(by_date)]
    if not rows:
        raise RuntimeError(f"{symbol}: no valid daily bars")

    exchange = meta.get("exchangeName") or meta.get("fullExchangeName") or ""
    if symbol.endswith(".HK") and (not exchange or exchange == "HKG"):
        exchange = "HKEX"
    info = {
        "exchangeName": exchange,
        "currency": meta.get("currency") or ("HKD" if symbol.endswith(".HK") else "USD"),
        "shortName": meta.get("shortName") or meta.get("longName") or symbol,
        "gmtoffset": gmtoffset,
    }
    return info, rows


def write_symbol(symbol: str, rows: list[dict], meta: dict) -> Path:
    as_of = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    payload = {
        "symbol": symbol,
        "source": "Yahoo Finance",
        "asOf": as_of,
        "meta": meta,
        "rows": rows,
    }
    path = DATA_DIR / baked_filename(symbol)
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return path


def load_index() -> dict:
    if INDEX_PATH.exists():
        return json.loads(INDEX_PATH.read_text(encoding="utf-8"))
    return {}


def main(argv: list[str]) -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    index = load_index()
    if argv:
        symbols = argv
    else:
        symbols = list(dict.fromkeys([*CATALOG_SYMBOLS, *index.keys()]))

    jar = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    crumb = refresh_session(opener)

    failed: list[str] = []
    for i, symbol in enumerate(symbols, 1):
        try:
            payload = fetch_chart(opener, symbol, crumb)
            meta, rows = chart_to_rows(symbol, payload)
            path = write_symbol(symbol, rows, meta)
            index[symbol] = path.name
            print(f"[{i}/{len(symbols)}] {symbol} {len(rows)} bars -> {path.name}", flush=True)
        except Exception as exc:  # noqa: BLE001
            failed.append(symbol)
            print(f"[{i}/{len(symbols)}] FAIL {symbol}: {exc}", flush=True)
        time.sleep(0.2)

    INDEX_PATH.write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if failed:
        print("FAILED:", ", ".join(failed), flush=True)
        return 1
    print(f"Updated {len(symbols)} symbols", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
