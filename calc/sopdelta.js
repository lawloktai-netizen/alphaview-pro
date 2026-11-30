/* SOP / 十四策略 Delta 揀倉。瀏覽器同 Node 都用得。
   揀最接近筆記目標或區間的已有合約。區間只顯示筆記寫明的範圍，
   揀倉用的中間值唔當筆記寫死的單一 Delta。冇鏈上 Delta 就交俾呼叫方標成估算。 */
(function (root) {
  'use strict';

  function indexWing(symbol) {
    const s = String(symbol || '').toUpperCase().replace(/^\^/, '').replace(/\s+/g, '');
    if (s === 'SPX' || s === 'SPXW' || s === '$SPX') return 50;
    return 5;
  }

  function point(target, label) {
    return { mode: 'delta', target: target, range: null, label: label };
  }
  function band(lo, hi, label) {
    return { mode: 'delta', target: (lo + hi) / 2, range: [lo, hi], label: label };
  }
  function bandPick(lo, hi, pick, label) {
    return { mode: 'delta', target: pick, range: [lo, hi], label: label };
  }
  function wing(anchor, sign) {
    return { mode: 'wing', anchor: anchor, sign: sign, label: '' };
  }

  const DTE_LAZY = { min: 40, aim: 45, label: '至少約 40–45 日' };
  const DTE_ADV = { min: 45, aim: 45, label: '至少約 45 日' };
  const DTE_WHEEL_PUT = { min: 30, aim: 30, label: '約 30 日或更長' };
  const DTE_WHEEL_CALL = { min: 14, max: 30, aim: 22, label: '約 14–30 日' };
  const DTE_SHORT_CALL = { min: 14, max: 31, aim: 21, label: '約 2 週至 1 個月' };
  const DTE_LEAP = { min: 365, aim: 365, label: '1 年以上' };

  function cspVariants() {
    return [
      {
        id: 'guide', name: '十四策略 約 0.2',
        source: '十四策略 Cash-Secured Put／Short Put',
        summary: '現金擔保 Put／Short Put：Delta 約 0.2。',
        legs: [point(0.2, '約 0.2')],
      },
      {
        id: 'wheel', name: '滾輪第一步 約 0.1–0.2',
        source: '滾輪 SOP 第一步（策略總表滾輪欄未寫 Delta）',
        nearDte: DTE_WHEEL_PUT,
        summary: '滾輪第一步：Delta 約 0.1–0.2，到期約 30 日或更長。單獨 CSP 先用約 0.2；要滾輪先揀呢個變體。',
        legs: [band(0.1, 0.2, '約 0.1–0.2')],
      },
    ];
  }

  function bullPutVariants() {
    return [
      {
        id: 'guide', name: '十四策略 約 0.2／0.15',
        source: '十四策略 Bull Put Spread',
        summary: '十四策略牛市看跌價差：短 Put 約 0.2，長 Put 約 0.15。懶人或進階指數 SOP 要另外揀，嗰個先至優先。',
        legs: [point(0.2, '約 0.2'), point(0.15, '約 0.15')],
      },
      {
        id: 'lazy', name: '懶人指數 SOP 約 0.16',
        source: '懶人版指數收租 SOP（優先於十四策略 0.2／0.15）',
        nearDte: DTE_LAZY,
        summary: '懶人指數 SOP：短 Put 約 0.16（筆記亦寫約低過現價 6%），長 Put 在短腿以下 {wing}，到期至少約 40–45 日。揀倉跟 Delta，差價用 SOP 的美元闊度。',
        legs: [point(0.16, '約 0.16（筆記亦寫約低 6%）'), wing(0, -1)],
      },
      {
        id: 'adv_up', name: '進階上升 SOP 約 0.2',
        source: '進階版上升／橫行 SOP（優先於十四策略 0.2／0.15）',
        nearDte: DTE_ADV,
        summary: '進階上升 SOP：短 Put 約 0.2（筆記亦寫約低過現價 4%），長 Put 在短腿以下 {wing}，到期至少約 45 日。',
        legs: [point(0.2, '約 0.2（筆記亦寫約低 4%）'), wing(0, -1)],
      },
    ];
  }

  function bearCallVariants() {
    return [
      {
        id: 'guide', name: '十四策略 約 0.2／0.15',
        source: '十四策略 Bear Call Spread（$10／$15 只是例子）',
        summary: '十四策略熊市看漲價差：短 Call 約 0.2，長 Call 約 0.15。例子行使價 $10／$15 唔當通用闊度。進階下跌 SOP 要另外揀。',
        legs: [point(0.2, '約 0.2'), point(0.15, '約 0.15')],
      },
      {
        id: 'adv_down', name: '進階下跌 SOP 約 0.2',
        source: '進階版下跌／橫行 SOP',
        nearDte: DTE_ADV,
        summary: '進階下跌 SOP：短 Call 約 0.2，長 Call 在短腿以上 {wing}，到期至少約 45 日。',
        legs: [point(0.2, '約 0.2'), wing(0, 1)],
      },
    ];
  }

  const RULES = {
    short_put: { variants: cspVariants() },
    csp: { variants: cspVariants() },
    short_call: {
      name: '沽出認購',
      source: '十四策略 Cash-Secured Call／Short Call',
      summary: 'Short Call：Delta 約 0.2。上方風險仍然無限。',
      legs: [point(0.2, '約 0.2')],
    },
    covered_call: {
      name: '備兌認購',
      source: '滾輪 SOP 接貨後備兌（策略總表滾輪欄未寫 Delta）',
      nearDte: DTE_WHEEL_CALL,
      summary: '滾輪接貨後 Covered Call：Delta 約 0.1–0.2，到期約 14–30 日。',
      legs: [{ mode: 'stock' }, band(0.1, 0.2, '約 0.1–0.2')],
    },
    bull_put: { variants: bullPutVariants() },
    bear_call: { variants: bearCallVariants() },
    short_straddle: {
      name: '沽出跨式',
      structure: 'straddle',
      source: '買入跨式筆記（平價、Delta 約 0.5）；沽出用同一行使價',
      summary: '同一平價行使價。Delta 約 0.5 來自買入跨式筆記，沽出跨式唔另設目標。',
      legs: [point(0.5, '約 0.5（平價）'), point(0.5, '約 0.5（平價）')],
    },
    iron_condor: {
      name: '鐵禿鷹',
      source: '十四策略：鐵鷹未列 Delta，用牛市看跌價差＋熊市看漲價差',
      summary: '鐵鷹本身冇獨立 Delta 同到期日。短 Put 約 0.2、長 Put 約 0.15，短 Call 約 0.2、長 Call 約 0.15。',
      legs: [
        point(0.15, '約 0.15（牛市看跌價差長 Put）'),
        point(0.2, '約 0.2（牛市看跌價差短 Put）'),
        point(0.2, '約 0.2（熊市看漲價差短 Call）'),
        point(0.15, '約 0.15（熊市看漲價差長 Call）'),
      ],
    },
    long_call: {
      name: '買入認購',
      source: 'Long Call 約 0.5–0.7（甚至 0.8）；策略指南節錄只寫到約 0.5–0.7',
      summary: 'Long Call：約 0.5–0.7（甚至 0.8）。區間入面揀，唔當筆記寫死一個數字。',
      legs: [bandPick(0.5, 0.8, 0.6, '約 0.5–0.7（甚至 0.8）')],
    },
    bull_call: {
      name: '牛市認購價差',
      source: '課堂合約（優先於策略指南節錄的短 Call 約 0.2–0.3）',
      summary: '牛市看漲價差：長 Call 約 0.5–0.7，短 Call 約 0.2–0.4。策略指南節錄的短 Call 係約 0.2–0.3，計算機跟課堂的 0.2–0.4。',
      legs: [
        band(0.5, 0.7, '約 0.5–0.7'),
        band(0.2, 0.4, '約 0.2–0.4'),
      ],
    },
    long_put: {
      name: '買入認沽',
      source: 'Long Put 約 0.5–0.7（甚至 0.8）；策略指南節錄只寫到約 0.5–0.7',
      summary: 'Long Put：約 0.5–0.7（甚至 0.8）。區間入面揀，唔當筆記寫死一個數字。',
      legs: [bandPick(0.5, 0.8, 0.6, '約 0.5–0.7（甚至 0.8）')],
    },
    bear_put: {
      name: '熊市認沽價差',
      source: '課堂合約（優先於策略指南節錄的短 Put 約 0.2–0.3）',
      summary: '熊市看跌價差：長 Put 約 0.5–0.7，短 Put 約 0.25–0.4。策略指南節錄的短 Put 係約 0.2–0.3，計算機跟課堂的 0.25–0.4。',
      legs: [
        band(0.5, 0.7, '約 0.5–0.7'),
        band(0.25, 0.4, '約 0.25–0.4'),
      ],
    },
    long_straddle: {
      name: '買入跨式',
      structure: 'straddle',
      source: '十四策略 Long Straddle',
      summary: '平價同一行使價，Delta 約 0.5。',
      legs: [point(0.5, '約 0.5（平價）'), point(0.5, '約 0.5（平價）')],
    },
    pmcc: {
      name: '窮人備兌／對角價差',
      source: '抄底 SOP 對角價差（優先於策略指南 LEAPS 約 0.7–0.85、短 Call 約 0.2）',
      nearDte: DTE_SHORT_CALL,
      summary: '長 LEAPS Call 約 0.7–0.8、一年以上；短 Call 約 0.2 以下至 0.2–0.3、約 2 週至 1 個月。長 Call 跌低過 0.4，筆記建議 roll 返約 0.7–0.8。',
      legs: [
        Object.assign(band(0.7, 0.8, '約 0.7–0.8'), {
          dte: DTE_LEAP,
          guidance: '跌低過 0.4，考慮 roll 返更深價內（約 0.7–0.8）',
          guidanceBelow: 0.4,
        }),
        bandPick(0, 0.30, 0.20, '約 0.2 以下至 0.2–0.3'),
      ],
    },
    protective_put: {
      variants: [
        {
          id: 'otm', name: '約 0.3 價外保險',
          source: '保護性認沽三檔（策略指南節錄只寫約 0.5–0.7）',
          summary: '價外便宜保險：Put 約 0.3。另外兩檔係約 0.5 平價，同約 0.7–0.8 價內。',
          legs: [{ mode: 'stock' }, point(0.3, '約 0.3 價外便宜保險')],
        },
        {
          id: 'atm', name: '約 0.5 平價對沖',
          source: '保護性認沽三檔（策略指南節錄只寫約 0.5–0.7）',
          summary: '平價短期事件對沖：Put 約 0.5。另外兩檔係約 0.3 價外，同約 0.7–0.8 價內。',
          legs: [{ mode: 'stock' }, point(0.5, '約 0.5 平價短期事件對沖')],
        },
        {
          id: 'itm', name: '約 0.7–0.8 價內鎖倉',
          source: '保護性認沽三檔（策略指南節錄只寫約 0.5–0.7）',
          summary: '價內近乎鎖死下跌：Put 約 0.7–0.8。另外兩檔係約 0.3 價外，同約 0.5 平價。',
          legs: [{ mode: 'stock' }, band(0.7, 0.8, '約 0.7–0.8 價內近乎鎖死下跌')],
        },
      ],
    },
    collar: {
      name: '領口',
      structure: 'collar',
      source: '十四策略領口（Delta 原文未列明）',
      summary: '筆記未指定 Delta。同到期、Put 行使價低於 Call。只用雙邊報價，喺期權金大致抵消（差距約一成半以內）的組合入面揀最窄的一對。唔會套 ±0.25。',
      legs: [
        { mode: 'stock' },
        { mode: 'collar-put', label: '未列 Delta，結構配對' },
        { mode: 'collar-call', label: '未列 Delta，結構配對' },
      ],
    },
  };

  function variantList(id) {
    const raw = RULES[id];
    if (!raw || !raw.variants) return [];
    return raw.variants.map(v => ({ id: v.id, name: v.name }));
  }

  function resolve(id, variantId, symbol) {
    const raw = RULES[id];
    if (!raw) return null;
    const chosen = raw.variants
      ? (raw.variants.find(v => v.id === variantId) || raw.variants[0])
      : raw;
    const dollars = indexWing(symbol);
    const wingText = dollars === 50 ? '$50（SPX）' : '$5';
    const legs = chosen.legs.map(leg => {
      const copy = Object.assign({}, leg);
      if (copy.mode === 'wing') {
        copy.dollars = dollars;
        copy.label = '短腿' + (copy.sign < 0 ? '以下 ' : '以上 ') + wingText;
      }
      if (!copy.dte && copy.mode !== 'wing' && copy.mode !== 'stock' && chosen.nearDte) copy.dte = chosen.nearDte;
      return copy;
    });
    return {
      id: id,
      variant: chosen.id || null,
      name: chosen.name || id,
      source: chosen.source || '',
      summary: String(chosen.summary || '').replace(/\{wing\}/g, wingText),
      nearDte: chosen.nearDte || null,
      structure: chosen.structure || 'delta',
      legs: legs,
    };
  }

  function chooseExpiry(items, spec) {
    const live = (items || []).filter(x => x && x.iso && x.dte > 0);
    if (!live.length || !spec) return null;
    const aim = spec.aim != null ? spec.aim : (spec.min != null ? spec.min : spec.max);
    function rank(x) {
      const below = spec.min != null && x.dte < spec.min;
      const above = spec.max != null && x.dte > spec.max;
      if (spec.min != null && spec.max != null) {
        if (below || above) {
          const gap = below ? spec.min - x.dte : x.dte - spec.max;
          return [1, gap, Math.abs(x.dte - aim), x.dte];
        }
        return [0, Math.abs(x.dte - aim), x.dte];
      }
      if (below) return [1, spec.min - x.dte, x.dte];
      return [0, Math.abs(x.dte - aim), x.dte];
    }
    const sorted = live.slice().sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
      return 0;
    });
    return sorted[0];
  }

  function marketPx(row) {
    if (!row) return 0;
    if (row.mid > 0) return row.mid;
    if (row.last > 0) return row.last;
    return 0;
  }
  function liquidity(row) {
    let s = 0;
    if (!row) return s;
    if (row.bid > 0 && row.ask > 0) s += 4;
    if (row.bid > 0) s += 1;
    if (row.ask > 0) s += 1;
    if (marketPx(row) > 0) s += 1;
    return s;
  }

  function measureRow(o) {
    const row = o.row;
    const type = o.type;
    const spot = o.spot;
    const T = Math.max(0, o.T || 0);
    if (!(spot > 0) || !o.bs) return null;
    if (row && row.delta != null && row.delta !== '' && Number.isFinite(+row.delta)) {
      return { delta: +row.delta, src: 'chain' };
    }
    let sigma = null;
    if (row && row.iv > 0.01 && row.iv < 5) sigma = row.iv;
    const px = marketPx(row);
    const strike = row ? row.strike : o.strike;
    if (!sigma && px > 0 && strike > 0 && T > 0 && o.impliedVol) {
      sigma = o.impliedVol(type, px, spot, strike, T, o.r || 0, o.q || 0);
    }
    if (!(sigma > 0)) sigma = o.iv > 0 ? o.iv : 0.3;
    if (!(strike > 0)) return null;
    const g = o.bs(type, spot, strike, T, o.r || 0, o.q || 0, Math.max(0.0001, sigma));
    return { delta: g.delta, src: 'est' };
  }

  function outsideRange(mag, spec) {
    if (!spec || !spec.range || !Number.isFinite(mag)) return false;
    return mag < spec.range[0] - 1e-9 || mag > spec.range[1] + 1e-9;
  }

  function snapWing(strikes, anchor, sign, dollars) {
    const sorted = [...new Set((strikes || []).filter(k => k > 0))].sort((a, b) => a - b);
    const goal = anchor + sign * dollars;
    const cands = sorted.filter(k => (sign < 0 ? k < anchor - 1e-6 : k > anchor + 1e-6));
    if (!cands.length) return null;
    cands.sort((a, b) => Math.abs(a - goal) - Math.abs(b - goal) || (sign < 0 ? b - a : a - b));
    return cands[0];
  }

  function pickCollar(puts, calls, spot) {
    const priced = rows => (rows || []).filter(r => marketPx(r) > 0);
    const two = rows => priced(rows).filter(r => r.bid > 0 && r.ask > 0);
    let ps = two(puts), cs = two(calls);
    if (!ps.length || !cs.length) { ps = priced(puts); cs = priced(calls); }
    const otmP = ps.filter(r => r.strike < spot);
    const otmC = cs.filter(r => r.strike > spot);
    const useP = otmP.length ? otmP : ps;
    const useC = otmC.length ? otmC : cs;
    const cands = [];
    for (const p of useP) {
      for (const c of useC) {
        if (!(p.strike < c.strike)) continue;
        const pp = marketPx(p), cp = marketPx(c);
        const gap = Math.abs(cp - pp) / Math.max(pp, cp);
        cands.push({ put: p, call: c, gap: gap, width: c.strike - p.strike });
      }
    }
    if (!cands.length) return null;
    const near = cands.filter(x => x.gap <= 0.15);
    const pool = near.length ? near : cands.slice();
    pool.sort((a, b) => (near.length ? a.width - b.width : a.gap - b.gap) || a.gap - b.gap || a.width - b.width);
    return pool[0];
  }

  function listedStrikes(book, type) {
    const rows = !book ? [] : (type === 'call' ? book.calls : book.puts);
    return (rows || []).map(r => r.strike).filter(k => k > 0).sort((a, b) => a - b);
  }

  function uncollide(group, type, listed) {
    const sorted = group.slice().sort((a, b) => (b.targetAbs || 0) - (a.targetAbs || 0));
    for (let i = 0; i < sorted.length; i++) {
      let k = sorted[i].strike;
      if (i > 0 && k != null) {
        const prev = sorted[i - 1].strike;
        const bad = type === 'put' ? k >= prev - 1e-9 : k <= prev + 1e-9;
        if (bad) {
          const next = type === 'put'
            ? listed.filter(s => s < prev - 1e-9).sort((a, b) => b - a)[0]
            : listed.filter(s => s > prev + 1e-9).sort((a, b) => a - b)[0];
          if (next != null) k = next;
        }
      }
      sorted[i].strike = k;
    }
  }

  function plan(opts) {
    const rule = opts.rule;
    const templateLegs = opts.templateLegs || [];
    const today = opts.today;
    const nearExpiry = opts.nearExpiry;
    const spot = opts.spot;
    const daysBetween = opts.daysBetween;
    const chain = opts.chain || (() => null);
    if (!rule) return { legs: [], note: null };
    const items = (opts.expirations || []).map(iso => ({ iso: iso, dte: daysBetween(today, iso) }));

    function bookOf(exp) {
      return chain(exp) || null;
    }
    function measure(row, type, expiry) {
      const T = Math.max(0, daysBetween(today, expiry)) / 365;
      return measureRow({
        row: row, type: type, spot: spot, T: T, r: opts.r, q: opts.q, iv: opts.iv,
        bs: opts.bs, impliedVol: opts.impliedVol,
      });
    }
    function rowsOf(exp, type) {
      const book = bookOf(exp);
      if (!book) return [];
      return type === 'call' ? (book.calls || []) : (book.puts || []);
    }
    function pickAbs(rows, type, expiry, spec) {
      const scored = [];
      for (const row of rows || []) {
        const m = measure(row, type, expiry);
        if (!m || !Number.isFinite(m.delta)) continue;
        const mag = Math.abs(m.delta);
        const inside = spec.range ? (mag >= spec.range[0] - 1e-9 && mag <= spec.range[1] + 1e-9) : true;
        scored.push({
          row: row, mag: mag, inside: inside, dist: Math.abs(mag - spec.target),
          liq: liquidity(row), measured: m,
        });
      }
      if (!scored.length) return null;
      const pool = spec.range ? scored.filter(s => s.inside) : scored;
      const use = pool.length ? pool : scored;
      use.sort((a, b) => a.dist - b.dist || b.liq - a.liq || Math.abs(a.row.strike - spot) - Math.abs(b.row.strike - spot));
      return use[0];
    }

    const out = templateLegs.map((d, i) => {
      const spec = rule.legs[i] || { mode: 'none' };
      const rec = {
        index: i, spec: spec, type: d.t, strike: null, expiry: nearExpiry,
        fallback: false, measured: null, targetAbs: spec.target || 0,
      };
      if (d.t === 'stock' || spec.mode === 'stock') {
        rec.type = 'stock';
        rec.expiry = null;
        return rec;
      }
      const lockedNear = opts.lockNear && spec.dte && rule.nearDte && spec.dte === rule.nearDte;
      if (!lockedNear && spec.mode !== 'wing' && spec.dte) {
        const hit = chooseExpiry(items, spec.dte);
        if (hit) rec.expiry = hit.iso;
      } else if (!lockedNear && d.far && opts.farExpiry) {
        rec.expiry = opts.farExpiry(nearExpiry, d.far);
      }
      return rec;
    });

    if (rule.structure === 'straddle') {
      const exp = (out.find(r => r.type !== 'stock') || {}).expiry || nearExpiry;
      const calls = rowsOf(exp, 'call');
      const puts = rowsOf(exp, 'put');
      const putBy = new Map(puts.map(r => [r.strike, r]));
      const target = (rule.legs.find(l => l && l.target != null) || {}).target || 0.5;
      let best = null;
      for (const c of calls) {
        const p = putBy.get(c.strike);
        if (!p) continue;
        const mc = measure(c, 'call', exp);
        const mp = measure(p, 'put', exp);
        if (!mc || !mp) continue;
        const dist = Math.abs(Math.abs(mc.delta) - target) + Math.abs(Math.abs(mp.delta) - target);
        const liq = liquidity(c) + liquidity(p);
        const rec = { strike: c.strike, dist: dist, liq: liq, call: mc, put: mp, spotDist: Math.abs(c.strike - spot) };
        if (!best || rec.dist < best.dist - 1e-9 || (Math.abs(rec.dist - best.dist) <= 1e-9 && (rec.liq > best.liq || (rec.liq === best.liq && rec.spotDist < best.spotDist)))) {
          best = rec;
        }
      }
      out.forEach(rec => {
        if (rec.type === 'stock') return;
        rec.expiry = exp;
        if (!best) { rec.fallback = true; return; }
        rec.strike = best.strike;
        rec.measured = rec.type === 'call' ? best.call : best.put;
      });
      return { legs: out, note: best ? null : '鏈上配唔到同一行使價的 Call 同 Put。' };
    }

    if (rule.structure === 'collar') {
      const exp = nearExpiry;
      const book = bookOf(exp) || { calls: [], puts: [] };
      const pair = pickCollar(book.puts, book.calls, spot);
      out.forEach(rec => {
        if (rec.type === 'stock') return;
        rec.expiry = exp;
        if (!pair) { rec.fallback = true; return; }
        const row = rec.spec.mode === 'collar-call' ? pair.call : pair.put;
        rec.strike = row.strike;
        rec.measured = measure(row, rec.type, exp);
      });
      return { legs: out, note: pair ? null : '鏈上配唔到可對沖期權金的 Put／Call，改用闊度 %。' };
    }

    out.forEach(rec => {
      if (rec.spec.mode !== 'delta') return;
      const hit = pickAbs(rowsOf(rec.expiry, rec.type), rec.type, rec.expiry, rec.spec);
      if (!hit) { rec.fallback = true; return; }
      rec.strike = hit.row.strike;
      rec.measured = hit.measured;
      rec.targetAbs = rec.spec.target || 0;
    });
    out.forEach(rec => {
      if (rec.spec.mode !== 'wing') return;
      const anchor = out[rec.spec.anchor];
      if (!anchor || anchor.strike == null) { rec.fallback = true; return; }
      rec.expiry = anchor.expiry;
      rec.targetAbs = 0;
      const rows = rowsOf(rec.expiry, rec.type);
      const k = snapWing(rows.map(r => r.strike), anchor.strike, rec.spec.sign, rec.spec.dollars);
      if (k == null) { rec.fallback = true; return; }
      rec.strike = k;
      const row = rows.find(r => Math.abs(r.strike - k) < 1e-9);
      rec.measured = row ? measure(row, rec.type, rec.expiry) : null;
    });

    const groups = new Map();
    out.forEach(rec => {
      if (rec.type === 'stock' || rec.strike == null) return;
      if (rec.spec.mode !== 'delta' && rec.spec.mode !== 'wing') return;
      const key = rec.expiry + '|' + rec.type;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(rec);
    });
    groups.forEach((group, key) => {
      if (group.length < 2) return;
      const type = key.slice(key.lastIndexOf('|') + 1);
      const exp = key.slice(0, key.lastIndexOf('|'));
      uncollide(group, type, listedStrikes(bookOf(exp), type));
    });
    out.forEach(rec => {
      if (rec.type === 'stock' || rec.strike == null) return;
      const row = rowsOf(rec.expiry, rec.type).find(r => Math.abs(r.strike - rec.strike) < 1e-6);
      if (row) rec.measured = measure(row, rec.type, rec.expiry);
    });
    return { legs: out, note: null };
  }

  const api = {
    indexWing: indexWing,
    chooseExpiry: chooseExpiry,
    measureRow: measureRow,
    outsideRange: outsideRange,
    snapWing: snapWing,
    pickCollar: pickCollar,
    plan: plan,
    resolve: resolve,
    variantList: variantList,
  };
  root.SopDelta = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
