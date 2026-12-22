/* 價格流向：讀取靜態期權快照，按行使價匯總成交額或未平倉金額。 */
(function () {
  'use strict';

  var COLORS = {
    callItm: '#1D4ED8',
    callOtm: '#93C5FD',
    putItm: '#DC2626',
    putOtm: '#F9A8D4'
  };

  var state = {
    index: null,
    current: null,
    expiry: '全部',
    definition: 'turnover'
  };

  function $(id) { return document.getElementById(id); }

  function num(x) {
    var n = typeof x === 'number' ? x : parseFloat(x);
    return Number.isFinite(n) ? n : 0;
  }

  function normalizeSymbol(raw) {
    var s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!s) return '';
    s = s.replace(/^HK\./, '').replace(/^US\./, '');
    if (/\.HK$/.test(s)) s = s.replace(/\.HK$/, '');
    if (/^\d{1,5}$/.test(s)) return String(parseInt(s, 10)).padStart(5, '0');
    return s.replace(/[^A-Z0-9.\-]/g, '');
  }

  function symbolList() {
    var symbols = state.index && state.index.symbols;
    if (Array.isArray(symbols)) return symbols;
    if (symbols && typeof symbols === 'object') {
      return Object.keys(symbols).map(function (id) {
        var meta = symbols[id] || {};
        meta.id = meta.id || id;
        return meta;
      });
    }
    return [];
  }

  function findSymbol(raw) {
    var symbol = normalizeSymbol(raw);
    var typed = String(raw || '').trim();
    var list = symbolList();
    for (var i = 0; i < list.length; i++) {
      var meta = list[i];
      if (meta.id === symbol || meta.displayCode === symbol || meta.id === typed) return meta;
      var aliases = meta.aliases || [];
      for (var j = 0; j < aliases.length; j++) {
        if (normalizeSymbol(aliases[j]) === symbol || aliases[j] === typed) return meta;
      }
      if (meta.name && meta.name === typed) return meta;
    }
    return null;
  }

  function fileFor(symbol) {
    var meta = findSymbol(symbol);
    if (meta && meta.file) return meta.file;
    return normalizeSymbol(symbol) + '.json';
  }

  function contractRight(c) {
    var t = String(c.type || c.right || '').toUpperCase();
    if (t === 'C' || t === 'CALL') return 'CALL';
    if (t === 'P' || t === 'PUT') return 'PUT';
    return '';
  }

  function moneyOf(contract, definition) {
    // Snapshots already store money: turnover and oi_money include the multiplier.
    if (definition === 'oi') {
      if (contract.oi_money != null && contract.oi_money !== '') {
        var stored = num(contract.oi_money);
        return stored > 0 ? stored : 0;
      }
      var oi = num(contract.open_interest != null ? contract.open_interest : contract.oi);
      var last = num(contract.last_price != null ? contract.last_price : contract.last);
      var mult = num(contract.multiplier) || 100;
      if (!(oi > 0) || !(last > 0) || !(mult > 0)) return 0;
      return oi * last * mult;
    }
    var turnover = num(contract.turnover);
    return turnover > 0 ? turnover : 0;
  }

  function snapshotMarket(snapshot) {
    var sym = String(snapshot.symbol || '');
    if (snapshot.market) return snapshot.market;
    if (sym.indexOf('HK.') === 0 || snapshot.group === '港股' || sym === 'HK.HSI') return 'HK';
    return 'US';
  }

  function snapshotCurrency(snapshot) {
    if (snapshot.currency) return snapshot.currency;
    return snapshotMarket(snapshot) === 'HK' ? 'HKD' : 'USD';
  }

  function expiryHasMoney(snapshot, expiry, definition) {
    var rows = snapshot.contracts || [];
    for (var i = 0; i < rows.length; i++) {
      if (expiry !== '全部' && rows[i].expiry !== expiry) continue;
      if (moneyOf(rows[i], definition) > 0) return true;
    }
    return false;
  }

  function parseDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  }

  function isUsMonthly(iso) {
    var d = parseDay(iso);
    if (!d) return false;
    return d.getUTCDay() === 5 && d.getUTCDate() >= 15 && d.getUTCDate() <= 21;
  }

  function isHkMonthly(iso) {
    var d = parseDay(iso);
    if (!d) return false;
    var y = d.getUTCFullYear();
    var m = d.getUTCMonth();
    var last = new Date(Date.UTC(y, m + 1, 0));
    while (last.getUTCDay() === 0 || last.getUTCDay() === 6) last.setUTCDate(last.getUTCDate() - 1);
    var prev = new Date(last.getTime());
    prev.setUTCDate(prev.getUTCDate() - 1);
    while (prev.getUTCDay() === 0 || prev.getUTCDay() === 6) prev.setUTCDate(prev.getUTCDate() - 1);
    return d.getTime() === prev.getTime();
  }

  function defaultExpiry(snapshot) {
    var expiries = snapshot.expiries || [];
    if (snapshot.defaultExpiry && (snapshot.defaultExpiry === '全部' || expiries.indexOf(snapshot.defaultExpiry) >= 0)) {
      return snapshot.defaultExpiry;
    }
    var market = snapshotMarket(snapshot);
    var monthlies = expiries.filter(function (e) {
      return market === 'HK' ? isHkMonthly(e) : isUsMonthly(e);
    }).sort();
    for (var i = 0; i < monthlies.length; i++) {
      if (expiryHasMoney(snapshot, monthlies[i], 'turnover')) return monthlies[i];
    }
    return '全部';
  }

  function aggregate(snapshot, expiry, definition) {
    var spot = num(snapshot.spot);
    var byStrike = {};
    var usable = 0;
    (snapshot.contracts || []).forEach(function (c) {
      if (expiry !== '全部' && c.expiry !== expiry) return;
      var strike = num(c.strike);
      if (!(strike > 0)) return;
      var money = moneyOf(c, definition);
      if (!(money > 0)) return;
      usable += 1;
      var row = byStrike[strike] || (byStrike[strike] = {
        strike: strike,
        callItm: 0, callOtm: 0, putItm: 0, putOtm: 0,
        call: 0, put: 0, total: 0
      });
      var right = contractRight(c);
      if (right === 'CALL') {
        if (strike < spot) row.callItm += money;
        else row.callOtm += money;
        row.call += money;
      } else if (right === 'PUT') {
        if (strike > spot) row.putItm += money;
        else row.putOtm += money;
        row.put += money;
      }
      row.total = row.call + row.put;
    });
    var allRows = Object.keys(byStrike).map(function (k) { return byStrike[k]; })
      .filter(function (r) { return r.total > 0; })
      .sort(function (a, b) { return b.strike - a.strike; });
    var totalPut = allRows.reduce(function (s, r) { return s + r.put; }, 0);
    var totalCall = allRows.reduce(function (s, r) { return s + r.call; }, 0);
    var maxPut = null;
    var maxCall = null;
    allRows.forEach(function (r) {
      if (!maxPut || r.put > maxPut.put) maxPut = r;
      if (!maxCall || r.call > maxCall.call) maxCall = r;
    });
    var maxPutRow = maxPut && maxPut.put > 0 ? maxPut : null;
    var maxCallRow = maxCall && maxCall.call > 0 ? maxCall : null;
    var band = 0.35;
    var shown = allRows.filter(function (r) {
      if (!(spot > 0)) return true;
      return Math.abs(r.strike - spot) / spot <= band;
    });
    if (!shown.length) shown = allRows;
    return {
      spot: spot,
      rows: shown,
      usable: usable,
      totalPut: totalPut,
      totalCall: totalCall,
      maxPut: maxPutRow,
      maxCall: maxCallRow
    };
  }

  function fmtMoney(n, currency) {
    var v = num(n);
    var sign = currency === 'HKD' ? 'HK$' : '$';
    if (v >= 1e8) return sign + (v / 1e8).toFixed(2) + ' 億';
    if (v >= 1e4) return sign + (v / 1e4).toFixed(1) + ' 萬';
    return sign + Math.round(v).toLocaleString('zh-HK');
  }

  function fmtSpot(n) {
    return num(n).toFixed(2);
  }

  function displayAsOf(raw) {
    var s = String(raw || '');
    var m = s.match(/(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2})?)?/);
    if (!m) return s || '—';
    return m[2] ? (m[1] + ' ' + m[2]) : m[1];
  }

  function displaySource(raw) {
    var s = String(raw || '');
    if (/yahoo/i.test(s)) return 'Yahoo Finance';
    if (/cboe/i.test(s)) return 'Cboe';
    if (/hkex|港交/i.test(s)) return '港交所';
    if (/futu/i.test(s)) return 'Futu';
    return s || '快照';
  }

  function fmtStrike(n) {
    var v = num(n);
    return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : String(v);
  }

  function distText(strike, spot) {
    if (!(spot > 0)) return '';
    var pct = (strike - spot) / spot * 100;
    if (Math.abs(pct) < 0.05) return '與現價相同';
    var abs = Math.abs(pct).toFixed(1);
    return pct > 0 ? ('只高現價' + abs + '%') : ('只低現價' + abs + '%');
  }

  function definitionLabel(definition) {
    return definition === 'oi' ? '未平倉 × 期權價' : '成交額';
  }

  function setStatus(html, isErr) {
    var el = $('status');
    el.hidden = !html;
    el.className = 'empty' + (isErr ? ' err' : '');
    el.innerHTML = html || '';
  }

  function renderGroupJumps() {
    var box = $('groupJumps');
    if (!box) return;
    var groups = (state.index && state.index.groups) || [];
    box.innerHTML = '';
    var all = document.createElement('button');
    all.type = 'button';
    all.className = !state.groupFilter ? 'on' : '';
    all.textContent = '全部';
    all.addEventListener('click', function () {
      state.groupFilter = '';
      renderPicker(state.selectedId || '', '');
    });
    box.appendChild(all);
    groups.forEach(function (group) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = state.groupFilter === group.id ? 'on' : '';
      btn.textContent = group.label;
      btn.addEventListener('click', function () {
        state.groupFilter = group.id;
        renderPicker(state.selectedId || '', '');
      });
      box.appendChild(btn);
    });
  }

  function renderPicker(active, query) {
    var box = $('picker');
    if (!box) return;
    renderGroupJumps();
    if (query == null) query = String(($('symbol') && $('symbol').value) || '');
    query = String(query || '').trim().toLowerCase();
    var groups = (state.index && state.index.groups) || [];
    var list = symbolList();
    box.innerHTML = '';
    var shown = 0;
    groups.forEach(function (group) {
      if (state.groupFilter && group.id !== state.groupFilter) return;
      var rows = list.filter(function (meta) {
        if (meta.group !== group.id) return false;
        if (!query) return true;
        var hay = [meta.id, meta.displayCode, meta.name, meta.optionSymbol].concat(meta.aliases || []).join(' ').toLowerCase();
        return hay.indexOf(query) >= 0;
      });
      if (!rows.length) return;
      var head = document.createElement('div');
      head.className = 'pick-group';
      head.textContent = group.label;
      box.appendChild(head);
      rows.forEach(function (meta) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pick' + (meta.id === active ? ' on' : '');
        btn.setAttribute('role', 'option');
        var tag = meta.noOptions ? '沒有期權數據' : (meta.label && meta.label !== meta.name ? meta.label : (meta.optionLabel || ''));
        btn.innerHTML = '<b>' + (meta.name || '') + ' ' + (meta.displayCode || meta.id) + '</b><span>' + tag + '</span>';
        btn.addEventListener('click', function () {
          $('symbol').value = meta.displayCode || meta.id;
          loadSymbol(meta.id);
        });
        box.appendChild(btn);
        shown += 1;
      });
    });
    if (!shown) {
      var empty = document.createElement('div');
      empty.className = 'pick-empty';
      empty.textContent = '沒有符合的代號';
      box.appendChild(empty);
    }
  }

  function fillExpirySelect(snapshot) {
    var sel = $('expiry');
    var expiries = snapshot.expiries || [];
    sel.innerHTML = '';
    var all = document.createElement('option');
    all.value = '全部';
    all.textContent = '全部';
    sel.appendChild(all);
    expiries.forEach(function (e) {
      var opt = document.createElement('option');
      opt.value = e;
      opt.textContent = e;
      sel.appendChild(opt);
    });
    if (state.expiry !== '全部' && expiries.indexOf(state.expiry) < 0) state.expiry = defaultExpiry(snapshot);
    sel.value = state.expiry;
    $('definition').value = state.definition;
    $('controls').hidden = false;
  }

  function renderChart(agg) {
    var svg = $('chart');
    var rows = agg.rows;
    var width = 360;
    var left = 46;
    var right = 10;
    var top = 8;
    var rowH = 16;
    var height = top + rows.length * rowH + 22;
    var plotW = width - left - right;
    var maxTotal = rows.reduce(function (m, r) { return Math.max(m, r.total); }, 0) || 1;
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', String(height));
    var parts = [];
    parts.push('<rect x="0" y="0" width="' + width + '" height="' + height + '" fill="#fff"/>');

    var spot = agg.spot;
    var spotY = null;
    rows.forEach(function (r, i) {
      var y = top + i * rowH;
      var x = left;
      var segs = [
        [r.callItm, COLORS.callItm],
        [r.callOtm, COLORS.callOtm],
        [r.putItm, COLORS.putItm],
        [r.putOtm, COLORS.putOtm]
      ];
      parts.push('<text x="' + (left - 6) + '" y="' + (y + 11) + '" text-anchor="end" font-size="9" fill="#64748B">' + fmtStrike(r.strike) + '</text>');
      segs.forEach(function (seg) {
        var w = plotW * (seg[0] / maxTotal);
        if (seg[0] > 0) {
          var drawW = Math.max(w, 1.6);
          parts.push('<rect x="' + x.toFixed(2) + '" y="' + (y + 3) + '" width="' + drawW.toFixed(2) + '" height="10" fill="' + seg[1] + '"/>');
          w = drawW;
        }
        x += w;
      });
      var mark = (agg.maxPut && r.strike === agg.maxPut.strike) || (agg.maxCall && r.strike === agg.maxCall.strike);
      if (mark) {
        parts.push('<circle cx="' + Math.min(width - 6, x + 6).toFixed(2) + '" cy="' + (y + 8) + '" r="3.2" fill="#0F766E"/>');
      }
      if (spotY == null && r.strike <= spot) spotY = y;
    });
    if (spotY != null) {
      parts.push('<line x1="' + left + '" y1="' + spotY + '" x2="' + (width - right) + '" y2="' + spotY + '" stroke="#94A3B8" stroke-dasharray="3 3"/>');
      parts.push('<rect x="' + (width - 78) + '" y="' + (spotY - 12) + '" width="70" height="12" fill="#fff"/>');
      parts.push('<text x="' + (width - right) + '" y="' + (spotY - 3) + '" text-anchor="end" font-size="9" fill="#475569">現價 ' + fmtSpot(spot) + '</text>');
    }
    parts.push('<text x="' + left + '" y="' + (height - 6) + '" font-size="9" fill="#94A3B8">金額</text>');
    svg.innerHTML = parts.join('');
    var wrap = svg.parentNode;
    if (wrap && spotY != null) {
      var svgH = svg.getBoundingClientRect().height;
      var spotPx = (spotY / height) * svgH;
      if (svgH > wrap.clientHeight + 8 && (spotPx < 8 || spotPx > wrap.clientHeight - 8)) {
        wrap.scrollTop = Math.max(0, spotPx - wrap.clientHeight / 2);
      } else {
        wrap.scrollTop = 0;
      }
    }
  }

  function renderNotes(snapshot, agg) {
    var box = $('notes');
    var html = '';
    if (agg.maxPut) {
      var share = agg.totalPut > 0 ? (agg.maxPut.put / agg.totalPut * 100) : 0;
      html += '<div class="note put"><strong>' + fmtStrike(agg.maxPut.strike) + ' Put錢聚集最多</strong>'
        + '<p>佔Put錢' + share.toFixed(1) + '%</p>'
        + '<p>重大阻力</p>'
        + '<p>' + fmtMoney(agg.maxPut.put, snapshot.currency) + '</p></div>';
    }
    if (agg.maxCall) {
      html += '<div class="note call"><strong>' + fmtStrike(agg.maxCall.strike) + ' Call錢最多</strong>'
        + '<p>' + distText(agg.maxCall.strike, agg.spot) + '</p>'
        + '<p>好淡分界線</p>'
        + '<p>' + fmtMoney(agg.maxCall.call, snapshot.currency) + '</p></div>';
    }
    function outside(row) {
      return row && agg.spot > 0 && Math.abs(row.strike - agg.spot) / agg.spot > 0.35;
    }
    if (outside(agg.maxPut) || outside(agg.maxCall)) {
      html += '<div class="note"><strong>標註行使價不在下圖範圍內</strong><p>下圖只畫現價上下 35% 的行使價。標註仍按全部行使價計算。</p></div>';
    }
    box.innerHTML = html;
  }

  function renderCurrent() {
    var snapshot = state.current;
    if (!snapshot) return;
    if ($('symbol')) $('symbol').value = '';
    var agg = aggregate(snapshot, state.expiry, state.definition);
    $('result').hidden = false;
    var selectedNow = findSymbol(state.selectedId || snapshot.symbol);
    $('nameLine').textContent = (selectedNow && selectedNow.label) || snapshot.label || ((snapshot.name || '') + ' ' + (snapshot.symbol || ''));
    $('spotLine').textContent = (snapshotCurrency(snapshot) === 'HKD' ? 'HK$' : '$') + fmtSpot(snapshot.spot);
    $('asofLine').innerHTML = '數據時間 <b>' + displayAsOf(snapshot.source_as_of || snapshot.asOf) + '</b>';
    $('sourceLine').innerHTML = '來源：<b>' + displaySource(snapshot.source) + '</b>';
    $('viewLine').innerHTML = '正在顯示 <b>' + definitionLabel(state.definition) + '</b>　到期日 <b>'
      + (state.expiry === '全部' ? '全部（快照內到期日合計）' : state.expiry) + '</b>';
    var basis = '';
    var first = (snapshot.contracts || [])[0];
    if (first && /settlement|結算/.test(String(first.price_basis || ''))) basis = '價格用港交所結算價。';
    else if (first && first.price_basis) basis = '價格用最後成交價。';
    var defText = state.definition === 'oi'
      ? '定義：未平倉 × 期權價。直接加總快照內的 oi_money，不再乘合約乘數。'
      : '定義：成交額。直接加總快照內的 turnover，不再乘合約乘數。';
    defText += basis;
    $('defLine').textContent = defText
      + '認購價內為行使價低於現價，認沽價內為行使價高於現價。'
      + (state.expiry === '全部' ? '全部是把快照內各到期日加總。' : ('只計到期日 ' + state.expiry + '。'));
    renderPicker(state.selectedId || snapshot.symbol, '');
    var selected = findSymbol(state.selectedId || snapshot.symbol);
    $('proxyLine').textContent = selected && selected.note ? selected.note : '';
    if ($('chartSource')) {
      $('chartSource').textContent = '來源：' + displaySource(snapshot.source)
        + '　數據時間 ' + displayAsOf(snapshot.source_as_of || snapshot.asOf);
    }
    fillExpirySelect(snapshot);
    if (!agg.rows.length) {
      $('chartCard').hidden = true;
      setStatus('<strong>未能繪製價格流向</strong>這個到期日與金額定義沒有可用數字，因此不顯示圖表。', true);
      return;
    }
    setStatus('');
    $('chartCard').hidden = false;
    renderChart(agg);
    renderNotes(snapshot, agg);
    $('rangeLine').textContent = '圖上顯示現價上下 35% 內的行使價。標註與佔比按目前選擇的到期日和定義，用全部行使價計算。';
  }

  function setQuery(symbol) {
    if (!history.replaceState) return;
    var params = new URLSearchParams();
    if (symbol) params.set('symbol', symbol);
    if (state.expiry) params.set('expiry', state.expiry);
    if (state.definition) params.set('def', state.definition);
    var next = '?' + params.toString();
    if (history.pushState && location.search !== next) history.pushState(null, '', next);
    else history.replaceState(null, '', next);
  }

  function showUnavailable(symbol, kind) {
    state.current = null;
    $('result').hidden = true;
    $('controls').hidden = true;
    $('chartCard').hidden = true;
    renderPicker(symbol || '', '');
    if (!symbol) {
      setStatus('<strong>請選擇代號</strong>可從列表選擇，或搜尋名稱與代號。', true);
      return;
    }
    var meta = findSymbol(symbol);
    var label = meta ? ((meta.name || '') + ' ' + (meta.displayCode || meta.id)) : symbol;
    if (kind === 'noOptions' || (meta && meta.noOptions)) {
      setStatus('<strong>沒有期權數據</strong>「' + label + '」沒有上市期權，因此不顯示圖表，也不使用估算數字。', true);
    } else if (meta && meta.optionSymbol && meta.optionSymbol !== meta.id) {
      setStatus('<strong>未有此代號的期權快照</strong>「' + label + '」。' + (meta.note || '') + '目前尚未提供 ' + meta.optionSymbol + ' 期權快照，因此不顯示圖表，也不使用估算數字。', true);
    } else {
      setStatus('<strong>未有此代號的期權快照</strong>「' + label + '」尚未提供期權快照，因此不顯示圖表，也不使用估算數字。', true);
    }
    state.expiry = '';
    state.definition = '';
    setQuery(meta ? meta.id : symbol);
  }

  function applyQueryDefaults(snapshot) {
    var params = new URLSearchParams(location.search);
    var expiry = params.get('expiry');
    var def = params.get('def');
    state.definition = def === 'oi' ? 'oi' : 'turnover';
    if (expiry === '全部' || (snapshot.expiries || []).indexOf(expiry) >= 0) state.expiry = expiry;
    else state.expiry = defaultExpiry(snapshot);
  }

  function loadSymbol(raw, fromUrl) {
    var meta = findSymbol(raw);
    if (!meta) {
      var q = String(raw || '').trim().toLowerCase();
      var hits = symbolList().filter(function (row) {
        var hay = [row.id, row.displayCode, row.name, row.optionSymbol].concat(row.aliases || []).join(' ').toLowerCase();
        return q && hay.indexOf(q) >= 0;
      });
      if (hits.length === 1) meta = hits[0];
    }
    var symbol = meta ? meta.id : normalizeSymbol(raw);
    if (!symbol) {
      showUnavailable('');
      return;
    }
    state.selectedId = symbol;
    if (meta && meta.noOptions) {
      showUnavailable(symbol, 'noOptions');
      return;
    }
    var file = fileFor(symbol);
    setStatus('正在讀取快照…');
    fetch('./data/' + file, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('missing');
      return res.json();
    }).then(function (snapshot) {
      if (!snapshot || snapshot.status === 'no_options' || !Array.isArray(snapshot.contracts) || !(num(snapshot.spot) > 0)) {
        throw new Error(snapshot && snapshot.status === 'no_options' ? 'noOptions' : 'bad');
      }
      snapshot.market = snapshotMarket(snapshot);
      snapshot.currency = snapshotCurrency(snapshot);
      state.current = snapshot;
      if (fromUrl) applyQueryDefaults(snapshot);
      else {
        state.expiry = defaultExpiry(snapshot);
        state.definition = 'turnover';
      }
      setStatus('');
      renderCurrent();
      $('symbol').value = '';
      setQuery(symbol);
    }).catch(function (err) {
      showUnavailable(symbol, err && err.message === 'noOptions' ? 'noOptions' : '');
    });
  }

  function boot() {
    fetch('./data/index.json', { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('index');
      return res.json();
    }).then(function (index) {
      state.index = index || { symbols: [] };
      renderPicker('');
      var params = new URLSearchParams(location.search);
      var initial = params.get('symbol') || '00700';
      $('symbol').value = initial;
      loadSymbol(initial, true);
    }).catch(function () {
      setStatus('<strong>未能讀取快照目錄</strong>價格流向需要 data/index.json。目前沒有可用數據。', true);
    });
  }

  $('expiry').addEventListener('change', function () {
    state.expiry = $('expiry').value;
    renderCurrent();
    if (state.current) setQuery(state.current.symbol);
  });
  $('definition').addEventListener('change', function () {
    state.definition = $('definition').value === 'oi' ? 'oi' : 'turnover';
    renderCurrent();
    if (state.current) setQuery(state.current.symbol);
  });
  window.addEventListener('popstate', function () {
    var params = new URLSearchParams(location.search);
    var symbol = params.get('symbol') || '00700';
    $('symbol').value = symbol;
    loadSymbol(symbol, true);
  });
  $('go').addEventListener('click', function () { loadSymbol($('symbol').value); });
  $('symbol').addEventListener('input', function () { renderPicker(state.selectedId || ''); });
  $('symbol').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') loadSymbol($('symbol').value);
  });
  boot();
})();
