// 期權價格流向分析 · Option Cash Flow — static GitHub Pages page.
// Data: baked snapshots under ./data/.
// No /api calls, no broker connection, no holdings.

(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ALL = 'ALL';

  // ---------------------------------------------------------------- i18n
  const I18N = {
    zh: {
      marketHkex: 'HKEX 港交所', marketCboe: 'CBOE 美股',
      spotLabel: '現價', multiplierLabel: '每張股數', expiryLabel: '到期日',
      callIntrinsic: 'Call 價內', callTime: 'Call 時間', putIntrinsic: 'Put 價內', putTime: 'Put 時間',
      filterAll: '全部', filterCall: '只看 Call', filterPut: '只看 Put', filterIntrinsic: '只看價內', filterTime: '只看時間值',
      zoomAll: '全部行使價', zoom30: '現價 ±30%', zoom20: '現價 ±20%', zoom10: '現價 ±10%',
      colStrike: '行使價', colCallPrice: 'Call 價', colPutPrice: 'Put 價',
      colCallOI: 'Call 未平倉', colPutOI: 'Put 未平倉', colCallVol: 'Call 成交量', colPutVol: 'Put 成交量',
      colCallCash: 'Call 資金', colPutCash: 'Put 資金', colTotalCash: '總資金', colActions: '操作',
      importMetaSymbol: '股票名稱 / 代號', importMetaSpot: '現價', importMetaMult: '每張合約股數', importMetaCurr: '貨幣符號',
      importFileLabel: '或上傳 CSV / JSON 檔案',
      fetchBtn: '載入快照', importBtn: '匯入 CSV / 貼上表格', png: '匯出圖片', csv: '匯出 CSV',
      heading: '價格流向', insights: '主力資金重點解讀', whatif: '模擬現價 (What-If)', reset: '重設現價',
      sentiment: '好淡資金結構', tableTitle: '期權鏈原始數據（可直接編輯，圖表即時更新）', addRow: '+ 新增行使價',
      simBadge: '模擬中', pickLabel: '選擇標的', pickPlaceholder: '搜尋名稱或代號，例如 00700、騰訊、NVDA、黃金',
      pickToggle: '展開 / 收起列表', basisOi: '未平倉金額', basisTurnover: '成交額',
      allExp: '全部到期日合計',
      placeholderHk: '港股代號或類別，如 00700、TCH、09988', placeholderUs: '美股代號，如 NVDA、AAPL、SPY',
      presetGold: '黃金 GLD', presetSilver: '白銀 SLV', presetBtc: 'BTC（IBIT）',
      groups: { US: '美股', HK: '港股', INDEX: '指數', BTC: 'BTC', GOLD: '黃金', SILVER: '白銀' },
      noOptionsTag: '沒有期權',
      langBtn: 'EN',
    },
    en: {
      marketHkex: 'HKEX', marketCboe: 'CBOE US',
      spotLabel: 'Spot', multiplierLabel: 'Multiplier', expiryLabel: 'Expiry',
      callIntrinsic: 'Call Intrinsic', callTime: 'Call Time', putIntrinsic: 'Put Intrinsic', putTime: 'Put Time',
      filterAll: 'All', filterCall: 'Calls only', filterPut: 'Puts only', filterIntrinsic: 'Intrinsic only', filterTime: 'Time value only',
      zoomAll: 'All strikes', zoom30: 'Spot ±30%', zoom20: 'Spot ±20%', zoom10: 'Spot ±10%',
      colStrike: 'Strike', colCallPrice: 'Call Px', colPutPrice: 'Put Px',
      colCallOI: 'Call OI', colPutOI: 'Put OI', colCallVol: 'Call Vol', colPutVol: 'Put Vol',
      colCallCash: 'Call $', colPutCash: 'Put $', colTotalCash: 'Total $', colActions: '',
      importMetaSymbol: 'Name / Symbol', importMetaSpot: 'Spot', importMetaMult: 'Contract multiplier', importMetaCurr: 'Currency',
      importFileLabel: 'or upload CSV / JSON file',
      fetchBtn: 'Load snapshot', importBtn: 'Import CSV / paste', png: 'Export PNG', csv: 'Export CSV',
      heading: 'Price Flow', insights: 'Key money takeaways', whatif: 'What-If spot', reset: 'Reset spot',
      sentiment: 'Call / Put money mix', tableTitle: 'Option chain (editable, chart updates live)', addRow: '+ Add strike',
      simBadge: 'Simulated', pickLabel: 'Choose symbol', pickPlaceholder: 'Search name or code, e.g. 00700, NVDA, GOLD',
      pickToggle: 'Show / hide list', basisOi: 'Open-interest money', basisTurnover: 'Turnover',
      allExp: 'All expiries combined',
      placeholderHk: 'HK code or class, e.g. 00700, TCH, 09988', placeholderUs: 'US ticker, e.g. NVDA, AAPL, SPY',
      presetGold: 'Gold GLD', presetSilver: 'Silver SLV', presetBtc: 'BTC (IBIT)',
      groups: { US: 'US stocks', HK: 'HK stocks', INDEX: 'Indices', BTC: 'BTC', GOLD: 'Gold', SILVER: 'Silver' },
      noOptionsTag: 'no options',
      langBtn: '中',
    },
  };

  // ---------------------------------------------------------------- state
  const state = {
    lang: 'zh',
    index: null,
    symbols: [],
    groups: [],
    symbolId: null,       // current universe id, null when imported
    snapshot: null,       // raw snapshot json
    meta: null,           // {name, source, sourceAsOf, currency, note}
    imported: null,       // imported dataset or null
    market: 'hkex',
    expiry: null,
    basis: 'oi',          // 'oi' | 'turnover'
    rows: [],             // editable rows for current expiry/basis
    baseSpot: 0,
    spot: 0,
    mult: 100,
    series: { callIntrinsic: true, callTime: true, putIntrinsic: true, putTime: true },
    filter: 'all',
    zoom: 'all',
    selectedStrike: null,
    highlightStrike: null,
    loadError: null,
  };

  const t = (k) => I18N[state.lang][k] ?? I18N.zh[k] ?? k;
  const isEn = () => state.lang === 'en';

  // ---------------------------------------------------------------- utils
  const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function fmtStrike(k) { const n = num(k); return Math.abs(n - Math.round(n)) < 1e-9 ? String(Math.round(n)) : String(+n.toFixed(3)); }
  function fmtPx(p) { const n = num(p); if (!n) return '0'; return n >= 100 ? n.toFixed(2) : String(+n.toFixed(4)); }
  function fmtInt(n) { return Math.round(num(n)).toLocaleString('en-US'); }
  function fmtMoney(v, cur) {
    const n = num(v); const a = Math.abs(n); const c = cur ?? currency();
    if (a >= 1e8) return c + (n / 1e8).toFixed(2) + (isEn() ? '00M' : '億');
    if (a >= 1e4) return c + (n / 1e4).toFixed(1) + (isEn() ? '0K' : '萬');
    return c + Math.round(n).toLocaleString('en-US');
  }
  function fmtMoneyFull(v) { return currency() + Math.round(num(v)).toLocaleString('en-US'); }
  function currency() {
    if (state.imported) return state.imported.currency || '$';
    const s = state.snapshot;
    if (s && s.currency) return s.currency;
    const id = state.symbolId || '';
    if (id === 'HK.HSI') return 'HK$';
    return id.startsWith('HK.') ? 'HK$' : '$';
  }
  function todayHKT() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch { return new Date().toISOString().slice(0, 10); }
  }
  function el(tag, attrs = {}, text) {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  }

  let bannerTimer = null;
  function banner(msg, kind = 'info', sticky = false) {
    const b = $('status-banner');
    b.className = 'status-banner ' + kind;
    b.textContent = msg;
    clearTimeout(bannerTimer);
    if (!sticky) bannerTimer = setTimeout(() => b.classList.add('hidden'), 6000);
  }

  // ---------------------------------------------------------------- data loading
  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
    return r.json();
  }

  async function loadIndex() {
    state.index = await getJSON('./data/index.json');
    state.groups = state.index.groups || [];
    state.symbols = state.index.symbols || [];
  }

  function symbolEntry(id) { return state.symbols.find((s) => s.id === id) || null; }

  function resolveQuery(q, market) {
    const raw = String(q || '').trim();
    if (!raw) return null;
    const up = raw.toUpperCase();
    const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');
    const cands = state.symbols.filter((s) => !market || (market === 'hkex' ? s.id.startsWith('HK.') || s.group === 'HK' : !(s.id.startsWith('HK.'))));
    const pool = cands.length ? cands : state.symbols;
    const exact = (s) => [s.id, s.displayCode, s.name, s.label, ...(s.aliases || [])].some((a) => norm(a) === norm(up));
    let hit = pool.find(exact) || state.symbols.find(exact);
    if (hit) return hit;
    // HK numeric code without leading zeros, e.g. 700
    if (/^\d{1,5}$/.test(up)) {
      const code = up.padStart(5, '0');
      hit = state.symbols.find((s) => s.id === 'HK.' + code);
      if (hit) return hit;
    }
    const partial = state.symbols.filter((s) => [s.id, s.displayCode, s.name, s.label, ...(s.aliases || [])].some((a) => norm(a).includes(norm(up))));
    return partial.length === 1 ? partial[0] : (partial.length ? { ambiguous: partial } : null);
  }

  async function loadSymbol(id) {
    const entry = symbolEntry(id);
    state.symbolId = id;
    state.imported = null;
    state.snapshot = null;
    state.rows = [];
    state.loadError = null;
    state.selectedStrike = null;
    updatePickerActive();
    updatePresets();
    if (!entry) { state.loadError = isEn() ? 'Unknown symbol.' : '搵唔到呢個標的。'; renderAll(); return; }
    state.market = id.startsWith('HK.') ? 'hkex' : 'cboe';
    updateMarketSwitch();
    if (entry.noOptions || entry.status === 'no_options' || !entry.hasSnapshot) {
      state.snapshot = { status: 'no_options', note: entry.note, name: entry.name };
      if (entry.file) { try { state.snapshot = await getJSON('./data/' + entry.file); } catch { /* keep */ } }
      renderAll();
      return;
    }
    try {
      const snap = await getJSON('./data/' + (entry.file || id + '.json'));
      state.snapshot = snap;
      if (snap.status && snap.status !== 'ok') { renderAll(); return; }
      if (!snap.contracts || !snap.contracts.length) { renderAll(); return; }
      state.baseSpot = num(snap.spot);
      state.spot = state.baseSpot;
      state.mult = num(snap.multiplier) || 100;
      state.expiry = defaultExpiry(snap);
      rebuildRows();
    } catch (e) {
      state.loadError = (isEn() ? 'Could not load snapshot: ' : '讀取快照失敗：') + e.message;
    }
    renderAll();
  }

  function expiryStats(snap) {
    const m = new Map();
    for (const c of snap.contracts || []) {
      const s = m.get(c.expiry) || { oi: 0, vol: 0, n: 0 };
      s.oi += num(c.open_interest); s.vol += num(c.volume); s.n++;
      m.set(c.expiry, s);
    }
    return m;
  }

  // Same monthly-expiry default as the previous live 價格流向 page.
  // US monthly: Friday whose day-of-month is 15–21. HK monthly: the business day
  // before the last business day of the month. snapshot.defaultExpiry wins when
  // it is listed. Otherwise take the first monthly still in the snapshot that
  // has turnover. A monthly that is missing or already dropped from the snapshot
  // is skipped, so the next remaining monthly is used. If none have turnover,
  // fall back to all expiries combined.
  function snapshotMarket(snap) {
    const sym = String(snap.symbol || '');
    if (snap.market) return snap.market;
    if (sym.indexOf('HK.') === 0 || snap.group === '港股' || sym === 'HK.HSI') return 'HK';
    return 'US';
  }
  function parseDay(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  }
  function isUsMonthly(iso) {
    const d = parseDay(iso);
    if (!d) return false;
    return d.getUTCDay() === 5 && d.getUTCDate() >= 15 && d.getUTCDate() <= 21;
  }
  function isHkMonthly(iso) {
    const d = parseDay(iso);
    if (!d) return false;
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const last = new Date(Date.UTC(y, m + 1, 0));
    while (last.getUTCDay() === 0 || last.getUTCDay() === 6) last.setUTCDate(last.getUTCDate() - 1);
    const prev = new Date(last.getTime());
    prev.setUTCDate(prev.getUTCDate() - 1);
    while (prev.getUTCDay() === 0 || prev.getUTCDay() === 6) prev.setUTCDate(prev.getUTCDate() - 1);
    return d.getTime() === prev.getTime();
  }
  function expiryHasTurnover(snap, expiry) {
    for (const c of snap.contracts || []) {
      if (expiry !== ALL && c.expiry !== expiry) continue;
      if (num(c.turnover) > 0) return true;
    }
    return false;
  }
  function defaultExpiry(snap) {
    const expiries = snap.expiries || [];
    if (snap.defaultExpiry && (snap.defaultExpiry === '全部' || snap.defaultExpiry === ALL || expiries.indexOf(snap.defaultExpiry) >= 0)) {
      return (snap.defaultExpiry === '全部' || snap.defaultExpiry === ALL) ? ALL : snap.defaultExpiry;
    }
    const market = snapshotMarket(snap);
    const monthlies = expiries.filter((e) => (market === 'HK' ? isHkMonthly(e) : isUsMonthly(e))).sort();
    for (const e of monthlies) {
      if (expiryHasTurnover(snap, e)) return e;
    }
    return ALL;
  }

  // Build editable rows (one per strike) from snapshot contracts for current expiry.
  function rebuildRows() {
    const snap = state.snapshot;
    if (!snap || !snap.contracts) { state.rows = []; return; }
    const basis = state.basis;
    const by = new Map();
    for (const c of snap.contracts) {
      if (state.expiry !== ALL && c.expiry !== state.expiry) continue;
      const k = num(c.strike);
      const r = by.get(k) || { strike: k, callPxW: 0, callQW: 0, callOI: 0, callVol: 0, callPxAny: 0, putPxW: 0, putQW: 0, putOI: 0, putVol: 0, putPxAny: 0, mult: num(c.multiplier) || state.mult };
      const oi = num(c.open_interest), vol = num(c.volume), px = num(c.last_price);
      const q = basis === 'turnover' ? vol : oi;
      const side = String(c.type).toUpperCase().startsWith('C') ? 'call' : 'put';
      r[side + 'OI'] += oi; r[side + 'Vol'] += vol;
      r[side + 'PxW'] += px * q; r[side + 'QW'] += q;
      if (px && !r[side + 'PxAny']) r[side + 'PxAny'] = px;
      by.set(k, r);
    }
    state.rows = [...by.values()].map((r) => ({
      strike: r.strike,
      callPrice: r.callQW > 0 ? r.callPxW / r.callQW : r.callPxAny,
      putPrice: r.putQW > 0 ? r.putPxW / r.putQW : r.putPxAny,
      callOI: r.callOI, putOI: r.putOI, callVol: r.callVol, putVol: r.putVol,
      mult: r.mult,
    })).sort((a, b) => b.strike - a.strike);
  }

  // ---------------------------------------------------------------- calculations
  function qtyOf(r, side) { return state.basis === 'turnover' ? num(r[side + 'Vol']) : num(r[side + 'OI']); }

  function compute() {
    const S = state.spot;
    const out = state.rows.map((r) => {
      const K = num(r.strike);
      const m = num(r.mult) || state.mult || 1;
      const o = { row: r, strike: K };
      for (const side of ['call', 'put']) {
        const px = Math.max(num(r[side + 'Price']), 0);
        const intr = side === 'call' ? Math.max(S - K, 0) : Math.max(K - S, 0);
        // Split the traded/settlement price: intrinsic part capped at the price, rest is time value.
        const intrPart = Math.min(intr, px);
        const timePart = Math.max(px - intr, 0);
        const q = qtyOf(r, side);
        o[side] = { px, intr, intrPart, timePart, qty: q, cash: q * px * m, cashIntr: q * intrPart * m, cashTime: q * timePart * m, mult: m };
      }
      o.total = o.call.cash + o.put.cash;
      return o;
    });
    return out;
  }

  function totals(calc) {
    const T = { callIntr: 0, callTime: 0, putIntr: 0, putTime: 0, callOI: 0, putOI: 0, callVol: 0, putVol: 0 };
    for (const o of calc) {
      T.callIntr += o.call.cashIntr; T.callTime += o.call.cashTime;
      T.putIntr += o.put.cashIntr; T.putTime += o.put.cashTime;
      T.callOI += num(o.row.callOI); T.putOI += num(o.row.putOI);
      T.callVol += num(o.row.callVol); T.putVol += num(o.row.putVol);
    }
    T.call = T.callIntr + T.callTime; T.put = T.putIntr + T.putTime; T.all = T.call + T.put;
    return T;
  }

  // Max pain on the chosen quantity basis (falls back to OI when basis quantities are all zero).
  function maxPain(calc) {
    if (!calc.length) return null;
    let useTurnover = state.basis === 'turnover';
    if (useTurnover && calc.every((o) => !o.row.callVol && !o.row.putVol)) useTurnover = false;
    const q = (o, s) => (useTurnover ? num(o.row[s + 'Vol']) : num(o.row[s + 'OI']));
    let best = null;
    for (const cand of calc) {
      const P = cand.strike; let pain = 0;
      for (const o of calc) {
        pain += q(o, 'call') * Math.max(P - o.strike, 0) * o.call.mult;
        pain += q(o, 'put') * Math.max(o.strike - P, 0) * o.put.mult;
      }
      if (!best || pain < best.pain) best = { strike: P, pain };
    }
    return best;
  }

  function keyLevels(calc) {
    const S = state.spot;
    const top = (arr, f) => arr.reduce((b, o) => (f(o) > 0 && (!b || f(o) > f(b)) ? o : b), null);
    return {
      resistance: top(calc.filter((o) => o.strike >= S), (o) => o.call.cash),
      support: top(calc.filter((o) => o.strike <= S), (o) => o.put.cash),
      pivot: top(calc, (o) => o.total),
      maxCall: top(calc, (o) => o.call.cash),
      maxPut: top(calc, (o) => o.put.cash),
      maxPain: maxPain(calc),
    };
  }

  // ---------------------------------------------------------------- visibility helpers
  function visibleSeries() {
    const v = { ...state.series };
    if (state.filter === 'call') { v.putIntrinsic = false; v.putTime = false; }
    if (state.filter === 'put') { v.callIntrinsic = false; v.callTime = false; }
    if (state.filter === 'intrinsic') { v.callTime = false; v.putTime = false; }
    if (state.filter === 'time') { v.callIntrinsic = false; v.putIntrinsic = false; }
    return v;
  }
  function chartRows(calc) {
    const kept = calc.filter((o) => o.call.qty > 0 || o.put.qty > 0 || (state.selectedStrike != null && Math.abs(state.selectedStrike - o.strike) < 1e-9));
    return kept.length ? kept : calc;
  }
  function visibleCalc(calc) {
    calc = chartRows(calc);
    if (state.zoom === 'all' || !(state.spot > 0)) return calc;
    const pct = { near30: 0.3, near20: 0.2, near10: 0.1 }[state.zoom] || 1;
    return calc.filter((o) => Math.abs(o.strike - state.spot) <= state.spot * pct + 1e-9);
  }

  function hasData() {
    if (state.imported) return true;
    const s = state.snapshot;
    return !!(s && (!s.status || s.status === 'ok') && s.contracts && s.contracts.length && !state.loadError);
  }

  // ---------------------------------------------------------------- render
  function renderAll() {
    renderHeaderMeta();
    if (!hasData()) { renderEmpty(); return; }
    $('empty-state')?.remove();
    document.querySelector('.chart-controls-bar').classList.remove('hidden');
    const calc = compute();
    renderChart(calc);
    renderInsights(calc);
    renderSlider();
    renderKpis(calc);
    renderTable(calc);
    renderFormula(calc);
  }

  function currentName() {
    if (state.imported) return state.imported.name || (isEn() ? 'Imported data' : '匯入數據');
    const e = symbolEntry(state.symbolId);
    const s = state.snapshot;
    if (!e && !s) return '—';
    const name = (s && s.name) || (e && e.name) || '';
    const code = e ? e.displayCode : '';
    return (name + ' ' + code).trim();
  }

  function renderHeaderMeta() {
    $('symbol-display').textContent = currentName();
    const sb = $('source-badge');
    if (state.imported) sb.textContent = isEn() ? 'Imported' : '匯入';
    else if (state.snapshot && state.snapshot.source) sb.textContent = String(state.snapshot.source).split(' (')[0];
    else sb.textContent = state.market === 'hkex' ? 'HKEX' : 'CBOE';
    $('simulated-badge').classList.toggle('hidden', !(hasData() && Math.abs(state.spot - state.baseSpot) > 1e-9));
    $('meta-spot-input').value = hasData() ? +state.spot.toFixed(4) : '';
    $('meta-mult-input').value = hasData() ? state.mult : '';

    const sel = $('expiry-select');
    const txt = $('meta-expiry-text');
    sel.innerHTML = '';
    if (state.imported) {
      sel.classList.add('hidden'); txt.classList.remove('hidden');
      txt.textContent = state.imported.expiration || (isEn() ? 'Imported' : '匯入數據');
    } else if (hasData()) {
      const exps = [...(state.snapshot.expiries || [])].sort();
      const st = expiryStats(state.snapshot);
      const all = document.createElement('option'); all.value = ALL; all.textContent = t('allExp'); sel.appendChild(all);
      for (const e of exps) {
        const o = document.createElement('option'); o.value = e;
        const s = st.get(e) || { oi: 0 };
        o.textContent = e + (e < todayHKT() ? (isEn() ? ' (expired)' : '（已到期）') : '') + ' · OI ' + fmtInt(s.oi);
        sel.appendChild(o);
      }
      sel.value = state.expiry || '';
      sel.classList.toggle('hidden', exps.length === 0);
      txt.classList.toggle('hidden', exps.length !== 0);
      txt.textContent = state.expiry || '—';
    } else {
      sel.classList.add('hidden'); txt.classList.remove('hidden'); txt.textContent = '—';
    }
    renderDataNote();
  }

  function renderDataNote() {
    const n = $('data-note');
    if (!n) return;
    if (state.imported) { n.textContent = isEn() ? 'Imported data (not a snapshot).' : '匯入嘅數據（唔係快照）。'; return; }
    const s = state.snapshot; const e = symbolEntry(state.symbolId);
    if (!s) { n.textContent = ''; return; }
    const parts = [];
    if (s.source_as_of) parts.push((isEn() ? 'Snapshot: ' : '快照：') + s.source_as_of);
    else if (e && e.sourceAsOf) parts.push((isEn() ? 'Snapshot: ' : '快照：') + e.sourceAsOf);
    if (s.spot_as_of) parts.push((isEn() ? 'Spot: ' : '現價：') + String(s.spot_as_of).split(' (')[0]);
    if (e && e.note) parts.push(e.note);
    if (s.proxy_note) parts.push(s.proxy_note);
    n.textContent = parts.join(' · ');
  }

  function renderEmpty() {
    document.querySelector('.chart-controls-bar').classList.add('hidden');
    const stage = $('chart-container');
    stage.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'empty-state'; box.id = 'empty-state';
    const e = symbolEntry(state.symbolId);
    let title, sub;
    if (state.loadError) { title = isEn() ? 'Data unavailable' : '未能讀取數據'; sub = state.loadError; }
    else if (state.snapshot && (state.snapshot.status === 'no_options' || (e && e.noOptions))) {
      title = isEn() ? 'No listed options' : '此標的沒有期權';
      sub = (e ? e.name + ' ' + e.displayCode + '：' : '') + (state.snapshot.note || (isEn() ? 'No option snapshot for this symbol.' : '沒有呢個標的嘅期權快照。'));
    } else if (state.snapshot) {
      title = isEn() ? 'No snapshot data' : '沒有快照數據';
      sub = state.snapshot.note || (isEn() ? 'The snapshot has no contracts.' : '快照入面冇合約數據。');
    } else { title = isEn() ? 'Choose a symbol' : '請選擇標的'; sub = ''; }
    box.innerHTML = '<strong>' + esc(title) + '</strong>' + esc(sub);
    stage.appendChild(box);
    $('formula-note').textContent = '';
    $('insights-list').innerHTML = '';
    $('preset-note').textContent = '';
    $('kpi-grid').innerHTML = '';
    $('chain-table-body').innerHTML = '';
    for (const id of ['bar-seg-ci', 'bar-seg-ct', 'bar-seg-pi', 'bar-seg-pt']) $(id).style.width = '0%';
    $('bar-call-pct').textContent = 'Call —'; $('bar-put-pct').textContent = 'Put —';
    $('slider-current-label').textContent = '—'; $('slider-delta-label').textContent = '';
  }

  // ---------------------------------------------------------------- chart
  const COLORS = { callIntrinsic: '#0072c6', callTime: '#7cc4fa', putIntrinsic: '#e11d48', putTime: '#fda4af' };

  function renderChart(calc) {
    const stage = $('chart-container');
    stage.innerHTML = '';
    const rows = visibleCalc(calc);
    const vis = visibleSeries();
    const cw = stage.clientWidth || 800;
    const mobile = cw < 640;
    const W = mobile ? Math.max(cw, 280) : Math.max(cw, 640);
    const callouts = !mobile;
    const mL = mobile ? 58 : 74;
    const mR = callouts ? 190 : 16;
    const mT = 26, mB = 40;
    const rowH = rows.length > 120 ? 12 : rows.length > 60 ? 16 : 24;
    const H = Math.max(320, mT + mB + rows.length * rowH);
    const plotW = W - mL - mR;

    const svg = el('svg', { class: 'cashflow-svg', width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '價格流向圖' });
    stage.appendChild(svg);
    if (!rows.length) {
      svg.appendChild(el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle' }, isEn() ? 'No strikes in this range' : '此範圍內沒有行使價'));
      return;
    }

    const val = (o, key) => (vis[key] ? (key === 'callIntrinsic' ? o.call.cashIntr : key === 'callTime' ? o.call.cashTime : key === 'putIntrinsic' ? o.put.cashIntr : o.put.cashTime) : 0);
    const keys = ['callIntrinsic', 'callTime', 'putIntrinsic', 'putTime'];
    const rowTotal = (o) => keys.reduce((s, k) => s + val(o, k), 0);
    const maxV = Math.max(...rows.map(rowTotal), 0) || 1;
    const x = (v) => mL + (v / maxV) * plotW;

    // grid + x labels
    const ticks = mobile ? 3 : 5;
    for (let i = 0; i <= ticks; i++) {
      const v = (maxV / ticks) * i;
      const gx = x(v);
      svg.appendChild(el('line', { class: 'grid-line', x1: gx, y1: mT - 6, x2: gx, y2: H - mB }));
      svg.appendChild(el('text', { x: gx, y: H - mB + 16, 'text-anchor': 'middle', 'font-size': 11 }, fmtMoney(v).replace(/\.0(?=萬|億)/, '')));
    }
    svg.appendChild(el('line', { class: 'axis-line', x1: mL, y1: mT - 6, x2: mL, y2: H - mB }));
    svg.appendChild(el('text', { x: mL - 8, y: mT - 12, 'text-anchor': 'end', 'font-size': 11 }, isEn() ? 'Strike' : '行使價'));

    const yTop = (i) => mT + i * rowH;
    const bh = Math.max(3, Math.min(8, (rowH - 4) / 2));

    rows.forEach((o, i) => {
      const g = el('g', { class: 'bar-group', 'data-strike': o.strike });
      if (state.selectedStrike != null && Math.abs(state.selectedStrike - o.strike) < 1e-9) g.classList.add('hl');
      const y0 = yTop(i);
      const step = Math.max(1, Math.ceil(13 / rowH));
      if (i % step === 0 || (state.selectedStrike != null && Math.abs(state.selectedStrike - o.strike) < 1e-9)) {
        g.appendChild(el('text', { class: 'strike-label', x: mL - 8, y: y0 + rowH / 2 + 4, 'text-anchor': 'end', 'font-size': rows.length > 120 ? 9 : 11 }, fmtStrike(o.strike)));
      }
      // Call bar (top), Put bar (bottom)
      let cx = mL;
      for (const k of ['callIntrinsic', 'callTime']) {
        const v = val(o, k); if (v <= 0) continue;
        const w = x(v) - mL;
        g.appendChild(el('rect', { class: 'seg', x: cx, y: y0 + (rowH / 2 - bh) - 1, width: Math.max(w, 0.6), height: bh, fill: COLORS[k] }));
        cx += w;
      }
      let px = mL;
      for (const k of ['putIntrinsic', 'putTime']) {
        const v = val(o, k); if (v <= 0) continue;
        const w = x(v) - mL;
        g.appendChild(el('rect', { class: 'seg', x: px, y: y0 + rowH / 2 + 1, width: Math.max(w, 0.6), height: bh, fill: COLORS[k] }));
        px += w;
      }
      const hit = el('rect', { class: 'bar-hit', x: 0, y: y0, width: W - mR + 4, height: rowH });
      hit.addEventListener('mousemove', (ev) => showTooltip(ev, o));
      hit.addEventListener('mouseleave', hideTooltip);
      hit.addEventListener('click', () => selectStrike(o.strike));
      g.appendChild(hit);
      svg.appendChild(g);
    });

    // Spot line, interpolated between neighbouring strikes (rows sorted high -> low)
    if (state.spot > 0) {
      const S = state.spot;
      let yS = null;
      if (S >= rows[0].strike) yS = rows.length === 1 ? yTop(0) + rowH / 2 : yTop(0);
      else if (S <= rows[rows.length - 1].strike) yS = yTop(rows.length - 1) + rowH;
      else {
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i].strike, b = rows[i + 1].strike;
          if (S <= a && S >= b) {
            const ya = yTop(i) + rowH / 2, yb = yTop(i + 1) + rowH / 2;
            yS = a === b ? ya : ya + ((a - S) / (a - b)) * (yb - ya);
            break;
          }
        }
      }
      if (yS != null) {
        svg.appendChild(el('line', { class: 'spot-line', x1: mL, y1: yS, x2: W - mR, y2: yS }));
        svg.appendChild(el('text', { class: 'spot-tag', x: mL - 8, y: yS - 4, 'text-anchor': 'end', 'font-size': 10.5 }, (isEn() ? 'Spot ' : '現價 ') + fmtStrike(+S.toFixed(2))));
      }
    }

    // Right-side callouts: resistance / pivot / support / max pain
    if (callouts) {
      const lv = keyLevels(calc);
      const items = [];
      if (lv.resistance) items.push({ strike: lv.resistance.strike, label: (isEn() ? 'Resistance ' : '阻力 ') + fmtStrike(lv.resistance.strike), color: '#0072c6' });
      if (lv.pivot) items.push({ strike: lv.pivot.strike, label: (isEn() ? 'Pivot ' : '樞紐 ') + fmtStrike(lv.pivot.strike), color: '#0d9488' });
      if (lv.support) items.push({ strike: lv.support.strike, label: (isEn() ? 'Support ' : '支持 ') + fmtStrike(lv.support.strike), color: '#e11d48' });
      if (lv.maxPain) items.push({ strike: lv.maxPain.strike, label: 'Max Pain ' + fmtStrike(lv.maxPain.strike), color: '#7c3aed' });
      const placed = [];
      for (const it of items) {
        const idx = rows.findIndex((o) => Math.abs(o.strike - it.strike) < 1e-9);
        if (idx < 0) continue;
        let y = yTop(idx) + rowH / 2;
        while (placed.some((p) => Math.abs(p - y) < 20)) y += 20;
        placed.push(y);
        const x1 = W - mR, x2 = W - mR + 14;
        svg.appendChild(el('line', { class: 'callout-line', x1, y1: yTop(idx) + rowH / 2, x2, y2: y }));
        const w = Math.min(mR - 20, it.label.length * 9 + 16);
        svg.appendChild(el('rect', { class: 'callout-box', x: x2, y: y - 9, width: w, height: 18, fill: it.color }));
        svg.appendChild(el('text', { class: 'callout-text', x: x2 + 7, y: y + 4 }, it.label));
      }
    }
  }

  function showTooltip(ev, o) {
    const tt = $('chart-tooltip');
    const c = currency();
    const line = (color, label, v) => '<div class="tt-row"><span class="tt-label"><span class="swatch" style="background:' + color + '"></span>' + label + '</span><span class="tt-val">' + fmtMoneyFull(v) + '</span></div>';
    const qtyLabel = state.basis === 'turnover' ? (isEn() ? 'Vol' : '成交量') : (isEn() ? 'OI' : '未平倉');
    tt.innerHTML =
      '<div class="tt-head"><span>' + (isEn() ? 'Strike ' : '行使價 ') + fmtStrike(o.strike) + '</span><span>' + fmtMoneyFull(o.total) + '</span></div>' +
      line(COLORS.callIntrinsic, t('callIntrinsic'), o.call.cashIntr) +
      line(COLORS.callTime, t('callTime'), o.call.cashTime) +
      line(COLORS.putIntrinsic, t('putIntrinsic'), o.put.cashIntr) +
      line(COLORS.putTime, t('putTime'), o.put.cashTime) +
      '<div class="tt-divider"></div>' +
      '<div class="tt-row"><span class="tt-label">Call ' + (isEn() ? 'price' : '價') + ' / ' + qtyLabel + '</span><span class="tt-val">' + fmtPx(o.call.px) + ' / ' + fmtInt(o.call.qty) + '</span></div>' +
      '<div class="tt-row"><span class="tt-label">Put ' + (isEn() ? 'price' : '價') + ' / ' + qtyLabel + '</span><span class="tt-val">' + fmtPx(o.put.px) + ' / ' + fmtInt(o.put.qty) + '</span></div>';
    tt.classList.remove('hidden');
    const pad = 14;
    let left = ev.clientX + pad, top = ev.clientY + pad;
    const r = tt.getBoundingClientRect();
    if (left + r.width > window.innerWidth - 8) left = ev.clientX - r.width - pad;
    if (top + r.height > window.innerHeight - 8) top = ev.clientY - r.height - pad;
    tt.style.left = Math.max(4, left) + 'px';
    tt.style.top = Math.max(4, top) + 'px';
  }
  function hideTooltip() { $('chart-tooltip').classList.add('hidden'); }

  function selectStrike(k) {
    state.selectedStrike = state.selectedStrike != null && Math.abs(state.selectedStrike - k) < 1e-9 ? null : k;
    renderAll();
    if (state.selectedStrike != null) {
      const tr = document.querySelector('#chain-table-body tr.selected-row');
      if (tr) tr.scrollIntoView({ block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------- sidebar
  function dist(k) {
    if (!(state.baseSpot > 0) && !(state.spot > 0)) return '';
    const d = ((k - state.spot) / state.spot) * 100;
    return (d >= 0 ? '+' : '') + d.toFixed(1) + '%';
  }

  function renderInsights(calc) {
    const lv = keyLevels(calc);
    const list = $('insights-list');
    list.innerHTML = '';
    const basisName = state.basis === 'turnover' ? t('basisTurnover') : t('basisOi');
    const add = (cls, title, role, sub, strike) => {
      const d = document.createElement('div');
      d.className = 'insight-item ' + cls;
      d.innerHTML = '<div class="insight-head"><span class="insight-title">' + esc(title) + '</span><span class="insight-role">' + esc(role) + '</span></div>' +
        '<div class="insight-sub"><span>' + esc(sub) + '</span></div>';
      if (strike != null) d.addEventListener('click', () => selectStrike(strike));
      list.appendChild(d);
    };
    if (lv.resistance) add('call-item', fmtStrike(lv.resistance.strike) + (isEn() ? ' Call money' : ' Call 資金最多'), isEn() ? 'Resistance' : '阻力', fmtMoney(lv.resistance.cash ?? lv.resistance.call.cash) + ' · ' + dist(lv.resistance.strike), lv.resistance.strike);
    if (lv.support) add('put-item', fmtStrike(lv.support.strike) + (isEn() ? ' Put money' : ' Put 資金最多'), isEn() ? 'Support' : '支持', fmtMoney(lv.support.put.cash) + ' · ' + dist(lv.support.strike), lv.support.strike);
    if (lv.pivot) add('', fmtStrike(lv.pivot.strike) + (isEn() ? ' total money' : ' 總資金最多'), isEn() ? 'Pivot' : '樞紐', fmtMoney(lv.pivot.total) + ' · ' + dist(lv.pivot.strike), lv.pivot.strike);
    if (lv.maxPain) add('', 'Max Pain ' + fmtStrike(lv.maxPain.strike), 'Max Pain', (isEn() ? 'vs spot ' : '距現價 ') + dist(lv.maxPain.strike), lv.maxPain.strike);
    if (!list.children.length) list.innerHTML = '<p class="preset-note">' + (isEn() ? 'No money in this selection.' : '目前選擇冇資金數據。') + '</p>';
    $('preset-note').textContent = (isEn() ? 'Money basis: ' : '金額定義：') + basisName + (state.basis === 'turnover'
      ? (isEn() ? ' (volume × price × multiplier).' : '（成交量 × 期權價 × 每張股數）。')
      : (isEn() ? ' (open interest × price × multiplier).' : '（未平倉 × 期權價 × 每張股數）。'));
  }

  function renderSlider() {
    const sl = $('spot-slider');
    const base = state.baseSpot > 0 ? state.baseSpot : state.spot;
    const strikes = state.rows.map((r) => num(r.strike));
    let lo = base * 0.8, hi = base * 1.2;
    if (strikes.length) { lo = Math.min(lo, Math.min(...strikes)); hi = Math.max(hi, Math.max(...strikes)); }
    if (!(hi > lo)) { lo = base * 0.8; hi = base * 1.2 || 1; }
    const step = base >= 1000 ? 5 : base >= 100 ? 0.5 : base >= 10 ? 0.05 : 0.01;
    sl.min = +lo.toFixed(4); sl.max = +hi.toFixed(4); sl.step = step;
    sl.value = state.spot;
    $('slider-min-label').textContent = fmtStrike(+lo.toFixed(2));
    $('slider-max-label').textContent = fmtStrike(+hi.toFixed(2));
    $('slider-current-label').textContent = fmtStrike(+state.spot.toFixed(2));
    const dl = $('slider-delta-label');
    const pct = base > 0 ? ((state.spot - base) / base) * 100 : 0;
    dl.textContent = (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%';
    dl.className = 'readout-delta' + (pct > 0 ? ' up' : pct < 0 ? ' down' : '');
  }

  function renderKpis(calc) {
    const T = totals(calc);
    const pc = (v) => (T.all > 0 ? (v / T.all) * 100 : 0);
    $('bar-call-pct').textContent = 'Call ' + pc(T.call).toFixed(1) + '%';
    $('bar-put-pct').textContent = 'Put ' + pc(T.put).toFixed(1) + '%';
    $('bar-seg-ci').style.width = pc(T.callIntr) + '%';
    $('bar-seg-ct').style.width = pc(T.callTime) + '%';
    $('bar-seg-pi').style.width = pc(T.putIntr) + '%';
    $('bar-seg-pt').style.width = pc(T.putTime) + '%';
    const lv = keyLevels(calc);
    const pcr = state.basis === 'turnover'
      ? (T.callVol > 0 ? T.putVol / T.callVol : null)
      : (T.callOI > 0 ? T.putOI / T.callOI : null);
    const boxes = [
      [isEn() ? 'Total money' : '總資金', fmtMoney(T.all), state.basis === 'turnover' ? t('basisTurnover') : t('basisOi')],
      [isEn() ? 'Call money' : 'Call 資金', fmtMoney(T.call), (isEn() ? 'Intrinsic ' : '價內 ') + pc(T.callIntr).toFixed(1) + '%'],
      [isEn() ? 'Put money' : 'Put 資金', fmtMoney(T.put), (isEn() ? 'Intrinsic ' : '價內 ') + pc(T.putIntr).toFixed(1) + '%'],
      [isEn() ? 'Put / Call money' : 'Put / Call 資金比', T.call > 0 ? (T.put / T.call).toFixed(2) : '—', ''],
      [(state.basis === 'turnover' ? (isEn() ? 'Put/Call volume' : 'Put/Call 成交量') : (isEn() ? 'Put/Call OI' : 'Put/Call 未平倉')), pcr == null ? '—' : pcr.toFixed(2), 'Call ' + fmtInt(state.basis === 'turnover' ? T.callVol : T.callOI) + ' · Put ' + fmtInt(state.basis === 'turnover' ? T.putVol : T.putOI)],
      ['Max Pain', lv.maxPain ? fmtStrike(lv.maxPain.strike) : '—', lv.maxPain ? dist(lv.maxPain.strike) : ''],
    ];
    $('kpi-grid').innerHTML = boxes.map(([l, v, s]) => '<div class="kpi-box"><div class="kpi-label">' + esc(l) + '</div><div class="kpi-value">' + esc(v) + '</div>' + (s ? '<div class="kpi-sub">' + esc(s) + '</div>' : '') + '</div>').join('');
  }

  function renderFormula() {
    const basis = state.basis === 'turnover' ? (isEn() ? 'volume' : '成交量') : (isEn() ? 'open interest' : '未平倉');
    $('formula-note').textContent = isEn()
      ? 'Money = ' + basis + ' × price × multiplier. Call intrinsic = max(spot − strike, 0); Put intrinsic = max(strike − spot, 0); intrinsic part = min(intrinsic, price); time value = max(price − intrinsic, 0). Prices: HKEX settlement (HK) / last trade (US) from the baked snapshot.'
      : '資金 = ' + basis + ' × 期權價 × 每張股數。Call 價內值 = max(現價 − 行使價, 0)；Put 價內值 = max(行使價 − 現價, 0)；價內部分 = min(價內值, 期權價)；時間值 = max(期權價 − 價內值, 0)。期權價：港股用港交所結算價，美股用最後成交價（預先寫入嘅快照）。';
  }

  // ---------------------------------------------------------------- table
  function renderTable(calc) {
    const tb = $('chain-table-body');
    tb.innerHTML = '';
    const turn = state.basis === 'turnover';
    document.querySelectorAll('#chain-table thead th').forEach((th) => {
      const k = th.getAttribute('data-i18n');
      if (k === 'colCallOI') th.textContent = turn ? t('colCallVol') : t('colCallOI');
      if (k === 'colPutOI') th.textContent = turn ? t('colPutVol') : t('colPutOI');
    });
    calc.forEach((o, i) => {
      const r = o.row;
      const tr = document.createElement('tr');
      const next = calc[i + 1];
      if (o.strike >= state.spot && (!next || next.strike < state.spot)) tr.classList.add('spot-divider');
      if (state.selectedStrike != null && Math.abs(state.selectedStrike - o.strike) < 1e-9) tr.classList.add('selected-row');
      const inp = (field, v, cls) => '<input class="cell-input ' + (cls || '') + '" type="number" step="any" data-field="' + field + '" value="' + (field === 'strike' ? +num(v).toFixed(4) : field.endsWith('Price') ? +num(v).toFixed(4) : num(v)) + '" />';
      tr.innerHTML =
        '<td>' + inp('strike', r.strike, 'strike-in') + '</td>' +
        '<td>' + inp('callPrice', r.callPrice) + '</td>' +
        '<td>' + inp(turn ? 'callVol' : 'callOI', turn ? r.callVol : r.callOI) + '</td>' +
        '<td>' + fmtMoneyFull(o.call.cash) + '</td>' +
        '<td>' + inp('putPrice', r.putPrice) + '</td>' +
        '<td>' + inp(turn ? 'putVol' : 'putOI', turn ? r.putVol : r.putOI) + '</td>' +
        '<td>' + fmtMoneyFull(o.put.cash) + '</td>' +
        '<td>' + fmtMoneyFull(o.total) + '</td>' +
        '<td><button type="button" class="del-row-btn" title="' + (isEn() ? 'Delete' : '刪除') + '">×</button></td>';
      tr.querySelectorAll('input').forEach((input) => {
        input.addEventListener('change', () => {
          const f = input.getAttribute('data-field');
          r[f] = Math.max(num(input.value), f === 'strike' ? -Infinity : 0);
          if (f === 'strike') state.rows.sort((a, b) => b.strike - a.strike);
          renderAll();
        });
      });
      tr.querySelector('.del-row-btn').addEventListener('click', () => {
        state.rows = state.rows.filter((x) => x !== r);
        renderAll();
      });
      tr.addEventListener('click', (ev) => { if (ev.target.tagName !== 'INPUT' && !ev.target.classList.contains('del-row-btn')) selectStrike(o.strike); });
      tb.appendChild(tr);
    });
  }

  // ---------------------------------------------------------------- import / export
  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) throw new Error(isEn() ? 'No data' : '冇數據');
    const delim = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
    const split = (l) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
    let header = null;
    const first = split(lines[0]);
    if (first.some((c) => /[a-zA-Z\u4e00-\u9fff]/.test(c) && !/^[\d.,-]+$/.test(c))) header = first.map((h) => h.toLowerCase().replace(/[\s_\-]/g, ''));
    const idx = (names, fallback) => { if (!header) return fallback; const i = header.findIndex((h) => names.includes(h)); return i >= 0 ? i : -1; };
    const iK = idx(['strike', 'strikeprice', '行使價'], 0);
    const iCP = idx(['callprice', 'calllast', 'callpx', 'call價', 'callsettle', 'callsettlement'], 1);
    const iCO = idx(['calloi', 'callopeninterest', 'call未平倉', 'callvolume', 'callvol'], 2);
    const iPP = idx(['putprice', 'putlast', 'putpx', 'put價', 'putsettle', 'putsettlement'], 3);
    const iPO = idx(['putoi', 'putopeninterest', 'put未平倉', 'putvolume', 'putvol'], 4);
    if (iK < 0) throw new Error(isEn() ? 'Strike column not found' : '搵唔到行使價欄');
    const rows = [];
    for (const l of lines.slice(header ? 1 : 0)) {
      const c = split(l);
      const k = parseFloat(String(c[iK]).replace(/,/g, ''));
      if (!Number.isFinite(k)) continue;
      const g = (i) => (i >= 0 && c[i] != null ? num(c[i]) : 0);
      rows.push({ strike: k, callPrice: g(iCP), callOI: g(iCO), putPrice: g(iPP), putOI: g(iPO), callVol: g(iCO), putVol: g(iPO), mult: null });
    }
    if (!rows.length) throw new Error(isEn() ? 'No valid rows' : '冇有效數據行');
    return rows.sort((a, b) => b.strike - a.strike);
  }

  function parseImport(text) {
    const s = text.trim();
    if (s.startsWith('{') || s.startsWith('[')) {
      const j = JSON.parse(s);
      const meta = {};
      let rows;
      if (Array.isArray(j)) rows = j;
      else if (Array.isArray(j.rows)) { rows = j.rows; Object.assign(meta, { name: j.name || j.symbol, spot: j.spotPrice ?? j.spot, mult: j.multiplier, currency: j.currency, expiration: j.expiration }); }
      else if (Array.isArray(j.contracts)) {
        // snapshot format
        const by = new Map();
        for (const c of j.contracts) {
          const r = by.get(num(c.strike)) || { strike: num(c.strike), callPrice: 0, callOI: 0, putPrice: 0, putOI: 0 };
          if (String(c.type).toUpperCase().startsWith('C')) { r.callPrice = num(c.last_price); r.callOI = num(c.open_interest); }
          else { r.putPrice = num(c.last_price); r.putOI = num(c.open_interest); }
          by.set(num(c.strike), r);
        }
        rows = [...by.values()];
        Object.assign(meta, { name: j.name || j.symbol, spot: j.spot, mult: j.multiplier });
      } else if (j.data && Array.isArray(j.data.options)) {
        // CBOE delayed quotes JSON
        const by = new Map();
        for (const o of j.data.options) {
          const m = /^([A-Z0-9]+?)(\d{6})([CP])(\d{8})$/.exec(o.option || '');
          if (!m) continue;
          const k = parseInt(m[4], 10) / 1000;
          const r = by.get(k) || { strike: k, callPrice: 0, callOI: 0, putPrice: 0, putOI: 0 };
          const px = o.bid > 0 && o.ask > 0 ? (o.bid + o.ask) / 2 : num(o.last_trade_price);
          if (m[3] === 'C') { r.callPrice = px; r.callOI = num(o.open_interest); } else { r.putPrice = px; r.putOI = num(o.open_interest); }
          by.set(k, r);
        }
        rows = [...by.values()];
        Object.assign(meta, { name: j.data.symbol, spot: j.data.current_price ?? j.data.close });
      } else throw new Error(isEn() ? 'Unrecognised JSON' : '未能識別嘅 JSON 格式');
      rows = rows.map((r) => ({ strike: num(r.strike), callPrice: num(r.callPrice), callOI: num(r.callOI), putPrice: num(r.putPrice), putOI: num(r.putOI), callVol: num(r.callOI), putVol: num(r.putOI), mult: null })).sort((a, b) => b.strike - a.strike);
      if (!rows.length) throw new Error(isEn() ? 'No valid rows' : '冇有效數據行');
      return { rows, meta };
    }
    return { rows: parseCSV(s), meta: {} };
  }

  const SAMPLE_CSV = 'Strike,CallPrice,CallOI,PutPrice,PutOI\n420,0.82,3900,72.10,6377\n400,2.35,6400,53.50,5905\n380,6.10,5200,36.40,4100\n350,19.20,3580,17.65,7320\n320,41.50,2100,6.30,5200\n300,60.20,1500,2.10,4800';

  function openImport() {
    $('import-symbol').value = state.imported ? state.imported.name || '' : currentName();
    $('import-spot').value = state.spot || '';
    $('import-mult').value = state.mult || 100;
    $('import-curr').value = currency();
    $('import-error').classList.add('hidden');
    $('import-modal').classList.remove('hidden');
    $('import-modal').setAttribute('aria-hidden', 'false');
  }
  function closeImport() { $('import-modal').classList.add('hidden'); $('import-modal').setAttribute('aria-hidden', 'true'); }

  function applyImport() {
    const err = $('import-error');
    try {
      const { rows, meta } = parseImport($('import-textarea').value);
      const spot = num($('import-spot').value) || num(meta.spot);
      if (!(spot > 0)) throw new Error(isEn() ? 'Please enter the spot price.' : '請輸入現價。');
      const mult = num($('import-mult').value) || num(meta.mult) || 100;
      rows.forEach((r) => { r.mult = mult; });
      state.imported = { name: $('import-symbol').value.trim() || meta.name || '', currency: $('import-curr').value.trim() || meta.currency || '$', expiration: meta.expiration || '' };
      state.snapshot = null; state.symbolId = null;
      state.rows = rows; state.mult = mult; state.baseSpot = spot; state.spot = spot;
      state.basis = 'oi';
      updateBasisToggle();
      closeImport();
      updatePickerActive(); updatePresets();
      renderAll();
      banner((isEn() ? 'Imported ' : '已匯入 ') + rows.length + (isEn() ? ' strikes.' : ' 個行使價。'), 'success');
    } catch (e) {
      err.textContent = e.message; err.classList.remove('hidden');
    }
  }

  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function fileStem() {
    const id = state.symbolId || (state.imported && state.imported.name) || 'import';
    return ('price-flow_' + id + '_' + (state.expiry && state.expiry !== ALL ? state.expiry : 'all')).replace(/[^\w.-]+/g, '_');
  }
  function exportCSV() {
    if (!hasData()) return;
    const calc = compute();
    const turn = state.basis === 'turnover';
    const head = ['Strike', 'CallPrice', turn ? 'CallVol' : 'CallOI', 'CallCash', 'CallIntrinsicCash', 'CallTimeCash', 'PutPrice', turn ? 'PutVol' : 'PutOI', 'PutCash', 'PutIntrinsicCash', 'PutTimeCash', 'TotalCash'];
    const lines = [head.join(',')];
    for (const o of calc) lines.push([o.strike, +o.call.px.toFixed(4), o.call.qty, o.call.cash.toFixed(2), o.call.cashIntr.toFixed(2), o.call.cashTime.toFixed(2), +o.put.px.toFixed(4), o.put.qty, o.put.cash.toFixed(2), o.put.cashIntr.toFixed(2), o.put.cashTime.toFixed(2), o.total.toFixed(2)].join(','));
    download(fileStem() + '.csv', new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  }
  function exportPNG() {
    const svg = $('chart-container').querySelector('svg');
    if (!svg) return;
    const clone = svg.cloneNode(true);
    // inline computed colours so the exported image matches the page
    const srcEls = svg.querySelectorAll('*'), dstEls = clone.querySelectorAll('*');
    srcEls.forEach((s, i) => {
      const cs = getComputedStyle(s);
      if (s.tagName === 'text') { dstEls[i].setAttribute('fill', cs.fill); dstEls[i].setAttribute('font-family', 'sans-serif'); }
      if (s.tagName === 'line') dstEls[i].setAttribute('stroke', cs.stroke);
    });
    clone.querySelectorAll('.bar-hit').forEach((n) => n.remove()); // hover targets are transparent only via page CSS
    const W = +svg.getAttribute('width'), H = +svg.getAttribute('height');
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const cv = document.createElement('canvas');
      cv.width = W * scale; cv.height = (H + 34) * scale;
      const ctx = cv.getContext('2d');
      ctx.scale(scale, scale);
      ctx.fillStyle = getComputedStyle(document.body).backgroundColor || '#fff';
      ctx.fillRect(0, 0, W, H + 34);
      ctx.fillStyle = getComputedStyle(document.body).color;
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(currentName() + ' · ' + (state.expiry === ALL ? t('allExp') : state.expiry || '') + ' · ' + (state.basis === 'turnover' ? t('basisTurnover') : t('basisOi')), 12, 22);
      ctx.drawImage(img, 0, 34);
      cv.toBlob((b) => b && download(fileStem() + '.png', b));
    };
    img.onerror = () => banner(isEn() ? 'PNG export failed.' : '匯出圖片失敗。', 'error');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  }

  // ---------------------------------------------------------------- picker UI
  function buildPicker() {
    const header = document.querySelector('header.topbar');
    const wrap = document.createElement('section');
    wrap.className = 'symbol-picker';
    wrap.innerHTML =
      '<div class="symbol-picker-bar">' +
      '<a class="back-link" href="../">← Ricky\'s Investment</a>' +
      '<label for="symbol-search" id="pick-label"></label>' +
      '<input id="symbol-search" type="search" autocomplete="off" inputmode="search" />' +
      '<button type="button" class="btn btn-sm btn-outline" id="pick-toggle"></button>' +
      '</div>' +
      '<div class="symbol-picker-panel" id="symbol-panel"></div>';
    header.insertAdjacentElement('afterend', wrap);
    const note = document.createElement('p');
    note.className = 'data-note'; note.id = 'data-note';
    document.querySelector('.chart-card-header').insertAdjacentElement('afterend', note);

    // money basis toggle
    const bt = document.createElement('div');
    bt.className = 'basis-toggle'; bt.id = 'basis-toggle';
    bt.innerHTML = '<button type="button" data-basis="oi"></button><button type="button" data-basis="turnover"></button>';
    document.querySelector('.filter-controls').prepend(bt);
    bt.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (state.imported && b.dataset.basis === 'turnover') { banner(isEn() ? 'Imported data has one quantity column only.' : '匯入數據只有一欄數量，未能切換成交額。', 'info'); return; }
      state.basis = b.dataset.basis;
      updateBasisToggle();
      if (!state.imported && state.snapshot && state.snapshot.contracts) rebuildRows();
      renderAll();
    });

    $('symbol-search').addEventListener('input', () => renderPicker($('symbol-search').value));
    $('symbol-search').addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        const hit = resolveQuery($('symbol-search').value, null);
        if (hit && !hit.ambiguous) { loadSymbol(hit.id); $('symbol-panel').classList.add('hidden'); }
        else if (hit && hit.ambiguous) renderPicker($('symbol-search').value);
        else banner(isEn() ? 'No matching symbol.' : '搵唔到相符嘅標的。', 'error');
      }
    });
    $('pick-toggle').addEventListener('click', () => $('symbol-panel').classList.toggle('hidden'));
    renderPicker('');
    if (window.innerWidth < 720) $('symbol-panel').classList.add('hidden');
  }

  function renderPicker(q) {
    const panel = $('symbol-panel');
    if (!panel) return; // password gate replaced the page; nothing to render
    panel.classList.remove('hidden');
    const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, '');
    const nq = norm(q);
    const match = (s) => !nq || [s.id, s.displayCode, s.name, s.label, ...(s.aliases || [])].some((a) => norm(a).includes(nq)) || (/^\d+$/.test(nq) && s.id === 'HK.' + nq.padStart(5, '0'));
    let html = '';
    for (const g of state.groups) {
      const list = state.symbols.filter((s) => s.group === g.id && match(s));
      if (!list.length) continue;
      html += '<div class="pick-group"><p class="pick-group-title">' + esc(t('groups')[g.id] || g.label) + ' · ' + list.length + '</p><div class="pick-chips">';
      for (const s of list) {
        const no = s.noOptions || s.status === 'no_options';
        html += '<button type="button" class="pick-chip' + (no ? ' no-opt' : '') + (s.id === state.symbolId ? ' active' : '') + '" data-id="' + esc(s.id) + '">' +
          esc(s.displayCode) + '<small>' + esc(s.name || '') + (no ? ' · ' + esc(t('noOptionsTag')) : '') + '</small></button>';
      }
      html += '</div></div>';
    }
    panel.innerHTML = html || '<p class="pick-empty">' + (isEn() ? 'No match.' : '冇相符標的。') + '</p>';
    panel.querySelectorAll('.pick-chip').forEach((b) => b.addEventListener('click', () => {
      loadSymbol(b.dataset.id);
      if (window.innerWidth < 720) panel.classList.add('hidden');
    }));
  }
  function updatePickerActive() {
    document.querySelectorAll('.pick-chip').forEach((b) => b.classList.toggle('active', b.dataset.id === state.symbolId));
  }
  function updatePresets() {
    document.querySelectorAll('#preset-buttons .pill-btn').forEach((b) => {
      const id = b.dataset.symbol || 'HK.' + (b.dataset.hkex || b.dataset.preset);
      b.classList.toggle('active', state.symbolId === id && !(b.dataset.preset && state.imported));
    });
  }
  function updateMarketSwitch() {
    document.querySelectorAll('#market-switch .mkt-btn').forEach((b) => b.classList.toggle('active', b.dataset.market === state.market));
    $('live-ticker-input').placeholder = state.market === 'hkex' ? t('placeholderHk') : t('placeholderUs');
    const dl = $('ticker-suggestions');
    dl.innerHTML = state.symbols.filter((s) => (state.market === 'hkex' ? s.id.startsWith('HK.') : !s.id.startsWith('HK.')))
      .map((s) => '<option value="' + esc(s.displayCode) + '">' + esc(s.name) + '</option>').join('');
  }
  function updateBasisToggle() {
    document.querySelectorAll('#basis-toggle button').forEach((b) => {
      b.classList.toggle('active', b.dataset.basis === state.basis);
      b.textContent = b.dataset.basis === 'oi' ? t('basisOi') : t('basisTurnover');
    });
  }

  // ---------------------------------------------------------------- language / theme
  function applyLang() {
    document.querySelectorAll('[data-i18n]').forEach((n) => { const k = n.getAttribute('data-i18n'); const v = t(k); if (v != null) n.textContent = v; });
    $('live-fetch-btn').textContent = t('fetchBtn');
    $('open-import-btn').textContent = t('importBtn');
    $('export-png-btn').textContent = t('png');
    $('export-csv-btn').textContent = t('csv');
    $('chart-heading').textContent = t('heading');
    $('insights-title').textContent = t('insights');
    $('whatif-title').textContent = t('whatif');
    $('reset-spot-btn').textContent = t('reset');
    $('sentiment-title').textContent = t('sentiment');
    $('table-title').textContent = t('tableTitle');
    $('add-row-btn').textContent = t('addRow');
    $('simulated-badge').textContent = t('simBadge');
    $('lang-toggle-btn').textContent = t('langBtn');
    $('pick-label').textContent = t('pickLabel');
    $('symbol-search').placeholder = t('pickPlaceholder');
    $('pick-toggle').textContent = t('pickToggle');
    $('import-modal-desc').textContent = isEn()
      ? 'Paste a table (Strike, CallPrice, CallOI/CallVol, PutPrice, PutOI/PutVol), or upload CSV / JSON (server rows, snapshot, or CBOE delayed-quotes JSON).'
      : '貼上表格（Strike, CallPrice, CallOI/CallVol, PutPrice, PutOI/PutVol），或上傳 CSV / JSON（伺服器 rows、快照格式，或 CBOE delayed quotes JSON）。';
    updateMarketSwitch();
    updateBasisToggle();
    renderPicker($('symbol-search').value);
    renderAll();
  }

  // ---------------------------------------------------------------- events
  function bind() {
    document.querySelectorAll('#preset-buttons .pill-btn').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.symbol || 'HK.' + (b.dataset.hkex || b.dataset.preset);
      loadSymbol(id);
    }));
    document.querySelectorAll('#market-switch .mkt-btn').forEach((b) => b.addEventListener('click', () => { state.market = b.dataset.market; updateMarketSwitch(); }));
    $('live-fetch-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const q = $('live-ticker-input').value;
      const hit = resolveQuery(q, state.market);
      if (!hit) { banner((isEn() ? 'No snapshot for "' : '冇「') + q + (isEn() ? '". Only symbols in the saved universe are available.' : '」嘅快照。只可以揀已儲存清單入面嘅標的。'), 'error'); return; }
      if (hit.ambiguous) { $('symbol-search').value = q; renderPicker(q); banner(isEn() ? 'Several matches, pick one from the list.' : '有幾個相符，請喺列表揀一個。', 'info'); return; }
      loadSymbol(hit.id);
    });

    $('legend-pills').addEventListener('click', (ev) => {
      const b = ev.target.closest('.legend-pill'); if (!b) return;
      const k = b.dataset.series; state.series[k] = !state.series[k];
      b.classList.toggle('active', state.series[k]);
      renderAll();
    });
    $('quick-filter-group').addEventListener('click', (ev) => {
      const b = ev.target.closest('.seg-btn'); if (!b) return;
      state.filter = b.dataset.filter;
      document.querySelectorAll('#quick-filter-group .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderAll();
    });
    $('zoom-select').addEventListener('change', () => { state.zoom = $('zoom-select').value; renderAll(); });
    $('expiry-select').addEventListener('change', () => { state.expiry = $('expiry-select').value; rebuildRows(); state.selectedStrike = null; renderAll(); });

    $('meta-spot-input').addEventListener('change', () => { const v = num($('meta-spot-input').value); if (v > 0) { state.spot = v; renderAll(); } });
    $('meta-mult-input').addEventListener('change', () => {
      const v = num($('meta-mult-input').value); if (v > 0) { state.mult = v; state.rows.forEach((r) => { r.mult = v; }); renderAll(); }
    });
    $('spot-slider').addEventListener('input', () => { state.spot = num($('spot-slider').value); renderAll(); });
    $('reset-spot-btn').addEventListener('click', () => { state.spot = state.baseSpot; renderAll(); });

    $('add-row-btn').addEventListener('click', () => {
      if (!hasData()) return;
      const ks = state.rows.map((r) => num(r.strike)).sort((a, b) => a - b);
      let step = 1;
      if (ks.length > 1) { const diffs = ks.slice(1).map((k, i) => +(k - ks[i]).toFixed(4)).filter((d) => d > 0); step = diffs.length ? Math.min(...diffs) : 1; }
      const k = ks.length ? +(ks[ks.length - 1] + step).toFixed(4) : state.spot;
      state.rows.push({ strike: k, callPrice: 0, putPrice: 0, callOI: 0, putOI: 0, callVol: 0, putVol: 0, mult: state.mult });
      state.rows.sort((a, b) => b.strike - a.strike);
      renderAll();
    });

    $('open-import-btn').addEventListener('click', openImport);
    $('close-import-btn').addEventListener('click', closeImport);
    $('cancel-import-btn').addEventListener('click', closeImport);
    $('import-modal').addEventListener('click', (ev) => { if (ev.target === $('import-modal')) closeImport(); });
    $('apply-import-btn').addEventListener('click', applyImport);
    $('load-sample-csv-btn').addEventListener('click', () => { $('import-textarea').value = SAMPLE_CSV; $('import-symbol').value = '範例 00700'; $('import-spot').value = '349.3'; $('import-mult').value = '100'; $('import-curr').value = 'HK$'; });
    $('import-file-input').addEventListener('change', async (ev) => {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      $('import-textarea').value = await f.text();
    });

    $('export-png-btn').addEventListener('click', exportPNG);
    $('export-csv-btn').addEventListener('click', exportCSV);

    $('lang-toggle-btn').addEventListener('click', () => { state.lang = isEn() ? 'zh' : 'en'; applyLang(); });
    $('theme-toggle-btn').addEventListener('click', () => {
      const root = document.documentElement;
      const dark = root.getAttribute('data-theme') === 'dark';
      root.setAttribute('data-theme', dark ? 'light' : 'dark');
      $('theme-toggle-btn').textContent = dark ? '☾' : '☀';
      renderAll();
    });

    let rt = null;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (hasData()) renderChart(compute()); }, 120); });
  }

  // ---------------------------------------------------------------- init
  async function init() {
    // Locked by the password gate: it swaps the body on DOMContentLoaded, so wait and re-check.
    if (document.readyState === 'loading') await new Promise((res) => document.addEventListener('DOMContentLoaded', res, { once: true }));
    await new Promise((res) => setTimeout(res, 0));
    if (!$('chart-container')) return;
    document.documentElement.setAttribute('data-theme', 'light');
    buildPicker();
    bind();
    try { await loadIndex(); }
    catch (e) { state.loadError = (isEn() ? 'Could not load symbol list: ' : '讀取標的清單失敗：') + e.message; }
    renderPicker('');
    updateBasisToggle();
    applyLang();
    const params = new URLSearchParams(location.search);
    const want = params.get('symbol');
    const hit = want ? resolveQuery(want, null) : null;
    await loadSymbol(hit && !hit.ambiguous ? hit.id : 'HK.00700');
    if (params.get('basis') === 'turnover') { state.basis = 'turnover'; updateBasisToggle(); rebuildRows(); renderAll(); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
