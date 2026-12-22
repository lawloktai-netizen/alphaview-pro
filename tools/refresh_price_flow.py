#!/usr/bin/env python3
"""Refresh price-flow/data/{SYMBOL}.json from public delayed option quotes.

The 價格流向 page is static and cannot call a broker API. It reads the JSON
snapshots written here. US names come from CBOE delayed quotes; HK names come
from the HKEX delayed widget, the same sources as tools/refresh_option_chains.py.

The page defaults to contract turnover (成交額). It can also show
open interest × last price × contract multiplier. A refresh must keep
turnover when the source publishes it. If a download has no turnover,
the script leaves an existing turnover snapshot in place.

Usage:
  python3 tools/refresh_price_flow.py
  python3 tools/refresh_price_flow.py NVDA 00700
"""
from __future__ import annotations

import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import refresh_option_chains as chains  # noqa: E402

OUT = ROOT / "price-flow" / "data"
WINDOW_DAYS = 40
HKT = timezone(timedelta(hours=8))
NAMES = {
    "NVDA": ("英偉達", "US", "USD", 100),
    "00700": ("騰訊控股", "HK", "HKD", 100),
}
ALIASES = {
    "NVDA": ["NVDA", "US.NVDA"],
    "00700": ["00700", "0700", "700", "0700.HK", "00700.HK", "HK.00700"],
}


def chosen_price(last: float, bid: float, ask: float):
    """Prefer last trade. HKEX delayed quotes often leave last at 0, so fall back to mid."""
    if last > 0:
        return chains.numish(last)
    if bid > 0 and ask > 0:
        return chains.numish((bid + ask) / 2)
    if bid > 0:
        return chains.numish(bid)
    if ask > 0:
        return chains.numish(ask)
    return 0


def page_symbol(raw: str) -> str:
    s = chains.normalize_symbol(raw)
    if s.endswith(".HK"):
        return f"{int(s.split('.')[0]):05d}"
    return s


def chain_symbol(page_sym: str) -> str:
    if page_sym.isdigit():
        return f"{int(page_sym):04d}.HK"
    return page_sym


def within_window(expiry: str, today: date) -> bool:
    try:
        exp = date.fromisoformat(expiry)
    except ValueError:
        return False
    delta = (exp - today).days
    return 0 <= delta <= WINDOW_DAYS


def compact_contracts(rows: list[dict], today: date) -> tuple[list[dict], list[str]]:
    kept = [r for r in rows if within_window(r["expiry"], today)]
    kept.sort(key=lambda r: (r["expiry"], r["strike"], r["right"]))
    expiries = sorted({r["expiry"] for r in kept})
    return kept, expiries


def fetch_cboe_contracts(sym: str) -> tuple[list[dict], float | None, str]:
    payload = chains.fetch_cboe(sym)
    data = payload.get("data") or {}
    want = chains.norm_root(sym)
    rows = []
    for o in data.get("options") or []:
        m = chains.OCC.match(o.get("option") or "")
        if not m or chains.norm_root(m.group(1)) != want:
            continue
        exp = chains.iso_from_yymmdd(m.group(2))
        if not exp:
            continue
        strike = chains.numish(int(m.group(4)) / 1000)
        last = float(o.get("last_trade_price") or 0)
        bid = float(o.get("bid") or 0)
        ask = float(o.get("ask") or 0)
        oi = int(float(o.get("open_interest") or 0))
        turnover = float(o.get("turnover") or o.get("trade_value") or 0)
        rows.append({
            "expiry": exp,
            "type": "CALL" if m.group(3) == "C" else "PUT",
            "strike": strike,
            "open_interest": oi,
            "last_price": chosen_price(last, bid, ask),
            "multiplier": 100,
            "volume": int(float(o.get("volume") or 0)),
            "turnover": chains.numish(turnover) if turnover > 0 else 0,
        })
    if not rows:
        raise RuntimeError(f"{sym}: no CBOE contracts")
    spot = data.get("current_price")
    as_of = payload.get("timestamp") or datetime.now(HKT).strftime("%Y-%m-%d %H:%M HKT")
    return rows, (float(spot) if spot else None), str(as_of)


def fetch_hk_contracts(sym: str) -> tuple[list[dict], float | None, str]:
    specs = chains.load_specs()
    ats = specs.get(sym)
    if not ats:
        raise RuntimeError(f"{sym}: no HKATS code")
    calendar = {}
    try:
        calendar = json.loads(chains.CAL_PATH.read_text(encoding="utf-8")).get("expiries") or {}
    except (OSError, json.JSONDecodeError):
        calendar = chains.fetch_hk_calendar()
    token = chains.hk_token()
    cons = chains.hk_widget(token, "getoptioncontractlist", ats=ats, type="1").get("conlist") or []
    code = str(int(sym.split(".")[0]))
    try:
        quote = chains.hk_widget(token, "getequityquote", sym=code).get("quote") or {}
    except Exception:
        quote = {}
    spot = chains.comma_num(quote.get("ls")) or chains.comma_num(quote.get("hc")) or None
    rows = []
    stamps = []
    for con in cons:
        cid = str(con.get("id") or "")
        if not chains.re.fullmatch(r"\d{6}", cid):
            continue
        probe = chains.hk_widget(token, "getderivativesoption", ats=ats, type="1", con=cid)
        if probe.get("lastupd"):
            stamps.append(probe["lastupd"])
        lo = str(probe.get("min") or "").replace(",", "")
        hi = str(probe.get("max") or "").replace(",", "")
        full = probe
        if lo and hi:
            full = chains.hk_widget(token, "getderivativesoption", ats=ats, type="1", con=cid, fr=lo, to=hi)
            if full.get("lastupd"):
                stamps.append(full["lastupd"])
        exp = calendar.get(cid) or chains.expiry_from_contract_id(cid)
        for row in full.get("optionlist") or []:
            strike = chains.comma_num(row.get("strike"))
            if strike <= 0:
                continue
            for right, side in (("C", "c"), ("P", "p")):
                q = row.get(side) or {}
                last = chains.comma_num(q.get("ls"))
                bid = chains.comma_num(q.get("bd"))
                ask = chains.comma_num(q.get("as"))
                oi = int(chains.comma_num(q.get("oi")))
                rows.append({
                    "expiry": exp,
                    "type": "CALL" if right == "C" else "PUT",
                    "strike": chains.numish(strike),
                    "open_interest": oi,
                    "last_price": chosen_price(last, bid, ask),
                    "multiplier": None,
                    "volume": int(chains.comma_num(q.get("vo"))),
                    "turnover": 0,
                })
    if not rows:
        raise RuntimeError(f"{sym}: no HKEX contracts")
    as_of = max((chains.hk_asof(s) for s in stamps), default=chains.hk_asof(None))
    return rows, (float(spot) if spot else None), as_of


def write_snapshot(page_sym: str, rows: list[dict], spot: float | None, as_of: str, source: str) -> dict:
    today = datetime.now(HKT).date()
    contracts, expiries = compact_contracts(rows, today)
    if not contracts or not spot:
        raise RuntimeError(f"{page_sym}: snapshot missing contracts or spot")
    name, market, currency, multiplier = NAMES.get(page_sym, (page_sym, "US" if not page_sym.isdigit() else "HK", "USD" if not page_sym.isdigit() else "HKD", 100))
    if page_sym.isdigit():
        specs_path = ROOT / "calc" / "hk_options.js"
        text = specs_path.read_text(encoding="utf-8")
        key = f"{int(page_sym):04d}.HK"
        marker = f'"{key}": ['
        i = text.find(marker)
        if i >= 0:
            multiplier = int(text[i + len(marker):].split(",", 1)[0].strip())
    for row in contracts:
        row["multiplier"] = row.get("multiplier") or multiplier
        row.setdefault("volume", 0)
        row.setdefault("turnover", 0)
    payload = {
        "symbol": page_sym,
        "aliases": ALIASES.get(page_sym, [page_sym]),
        "name": name,
        "market": market,
        "currency": currency,
        "spot": chains.numish(spot),
        "spotAsOf": as_of,
        "multiplier": multiplier,
        "asOf": as_of,
        "source": source,
        "defaultDefinition": "turnover",
        "expiries": expiries,
        "contracts": contracts,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{page_sym}.json"
    if path.exists():
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            old = {}
        old_source = str(old.get("source") or "")
        if any(tag in old_source for tag in ("HKEX DTOP", "Cboe", "Yahoo Finance")):
            raise RuntimeError(f"{page_sym}: keeping existing HKEX/Cboe/Yahoo snapshot")
        old_turnover = any(float(c.get("turnover") or 0) > 0 for c in old.get("contracts") or [])
        new_turnover = any(float(c.get("turnover") or 0) > 0 for c in contracts)
        if old_turnover and not new_turnover:
            raise RuntimeError(f"{page_sym}: source has no turnover; keeping existing snapshot")
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{page_sym} {path.stat().st_size} bytes  {as_of}  {len(expiries)} expiries  {len(contracts)} contracts  {source}")
    return {
        "file": f"{page_sym}.json",
        "name": name,
        "market": market,
        "displayCode": page_sym,
        "asOf": as_of,
        "spot": payload["spot"],
        "aliases": payload["aliases"],
        "source": source,
    }


def load_index() -> dict:
    try:
        return json.loads((OUT / "index.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"symbols": {}}


def main(argv: list[str]) -> int:
    raw = [s for s in argv if s.strip()] or ["NVDA", "00700"]
    symbols = [page_symbol(s) for s in raw]
    index = load_index()
    meta = {}
    failed = []
    for page_sym in symbols:
        try:
            src_sym = chain_symbol(page_sym)
            if src_sym.endswith(".HK"):
                rows, spot, as_of = fetch_hk_contracts(src_sym)
                source = "HKEX delayed"
            else:
                rows, spot, as_of = fetch_cboe_contracts(src_sym)
                source = "CBOE delayed"
            meta[page_sym] = write_snapshot(page_sym, rows, spot, as_of, source)
        except Exception as e:  # noqa: BLE001
            print(f"FAIL {page_sym}: {e}", file=sys.stderr)
            failed.append(page_sym)
    if failed and len(failed) == len(symbols):
        print("all symbols failed; leaving existing snapshots unchanged", file=sys.stderr)
        return 1
    OUT.mkdir(parents=True, exist_ok=True)
    # Keep the universe list. A refresh only updates snapshot files that were rewritten.
    if isinstance(index.get("symbols"), list):
        by_id = {row.get("id"): row for row in index["symbols"] if isinstance(row, dict)}
        for page_sym, info in meta.items():
            row = by_id.get(page_sym)
            if not row:
                continue
            row["hasSnapshot"] = True
            if info.get("asOf"):
                row["asOf"] = info["asOf"]
            if info.get("spot") is not None:
                row["spot"] = info["spot"]
        index["generated"] = datetime.now(HKT).strftime("%Y-%m-%d %H:%M HKT")
        (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    else:
        sources = sorted({(meta[s] or {}).get("source") or "" for s in meta})
        (OUT / "index.json").write_text(json.dumps({
            "generated": datetime.now(HKT).strftime("%Y-%m-%d %H:%M HKT"),
            "source": " + ".join(s for s in sources if s) or "CBOE delayed + HKEX delayed",
            "defaultDefinition": "turnover",
            "symbols": dict(sorted(meta.items())),
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if failed:
        print("partial failure: " + ", ".join(failed), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
