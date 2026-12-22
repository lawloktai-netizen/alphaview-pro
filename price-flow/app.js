/* 價格流向：讀取靜態期權快照，按行使價匯總未平倉金額。 */
(function () {
  'use strict';

  var COLORS = {
    callItm: '#1D4ED8',
    callOtm: '#93C5FD',
    putItm: '#DC2626',
    putOtm: '#F9A8D4'
  };

  var state = { index: null, current: null };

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

  function fileFor(symbol) {
    var symbols = (state.index && state.index.symbols) || {};
    if (symbols[symbol]) return symbols[symbol].file || (symbol + '.json');
    var keys = Object.keys(symbols);
    for (var i = 0; i < keys.length; i++) {
      var meta = symbols[keys[i]] || {};
      var aliases = meta.aliases || [];
      if (keys[i] === symbol || meta.displayCode === symbol) return meta.file || (keys[i] + '.json');
      for (var j = 0; j < aliases.length; j++) {
        if (normalizeSymbol(aliases[j]) === symbol) return meta.file || (keys[i] + '.json');
      }
    }
    return symbol + '.json';
  }

  function moneyOf(contract, multiplier) {
    var oi = num(contract.oi);
    var last = num(contract.last);
    if (!(oi > 0) || !(last > 0) || !(multiplier > 0)) return 0;
    return oi * last * multiplier;
  }

  function aggregate(snapshot) {
    var spot = num(snapshot.spot);
    var multiplier = num(snapshot.multiplier) || 100;
    var byStrike = {};
    var usable = 0;
    (snapshot.contracts || []).forEach(function (c) {
      var strike = num(c.strike);
      if (!(strike > 0)) return;
      var money = moneyOf(c, multiplier);
      if (!(money > 0)) return;
      usable += 1;
      var row = byStrike[strike] || (byStrike[strike] = {
        strike: strike,
        callItm: 0, callOtm: 0, putItm: 0, putOtm: 0,
        call: 0, put: 0, total: 0
      });
      var right = String(c.right || c.type || '').toUpperCase();
      if (right === 'C' || right === 'CALL') {
        if (strike < spot) row.callItm += money;
        else row.callOtm += money;
        row.call += money;
      } else if (right === 'P' || right === 'PUT') {
        if (strike > spot) row.putItm += money;
        else row.putOtm += money;
        row.put += money;
      }
      row.total = row.call + row.put;
    });
    var allRows = Object.keys(byStrike).map(function (k) { return byStrike[k]; })
      .filter(function (r) { return r.total > 0; })
      .sort(function (a, b) { return b.strike - a.strike; });
    var rows = allRows;
    var totalPut = rows.reduce(function (s, r) { return s + r.put; }, 0);
    var totalCall = rows.reduce(function (s, r) { return s + r.call; }, 0);
    var maxPut = null;
    var maxCall = null;
    rows.forEach(function (r) {
      if (!maxPut || r.put > maxPut.put) maxPut = r;
      if (!maxCall || r.call > maxCall.call) maxCall = r;
    });
    var maxPutRow = maxPut && maxPut.put > 0 ? maxPut : null;
    var maxCallRow = maxCall && maxCall.call > 0 ? maxCall : null;
    var band = 0.35;
    var shown = allRows.filter(function (r) {
      if (maxPutRow && r.strike === maxPutRow.strike) return true;
      if (maxCallRow && r.strike === maxCallRow.strike) return true;
      if (!(spot > 0)) return true;
      return Math.abs(r.strike - spot) / spot <= band;
    });
    return {
      spot: spot,
      multiplier: multiplier,
      rows: shown,
      allCount: allRows.length,
      usable: usable,
      totalPut: totalPut,
      totalCall: totalCall,
      maxPut: maxPutRow,
      maxCall: maxCallRow,
      band: band
    };
  }

  function fmtMoney(n, currency) {
    var v = num(n);
    var sign = currency === 'HKD' ? 'HK$' : '$';
    if (v >= 1e8) return sign + (v / 1e8).toFixed(2) + ' 億';
    if (v >= 1e4) return sign + (v / 1e4).toFixed(1) + ' 萬';
    return sign + Math.round(v).toLocaleString('zh-HK');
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

  function setStatus(html, isErr) {
    var el = $('status');
    el.hidden = !html;
    el.className = 'empty' + (isErr ? ' err' : '');
    el.innerHTML = html || '';
  }

  function renderChips(active) {
    var box = $('chips');
    var symbols = (state.index && state.index.symbols) || {};
    box.innerHTML = '';
    Object.keys(symbols).forEach(function (sym) {
      var meta = symbols[sym];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (sym === active ? ' on' : '');
      btn.textContent = (meta.name || '') + ' ' + (meta.displayCode || sym);
      btn.addEventListener('click', function () {
        $('symbol').value = meta.displayCode || sym;
        loadSymbol(sym);
      });
      box.appendChild(btn);
    });
  }

  function renderChart(snapshot, agg) {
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
      parts.push('<text x="' + (width - right) + '" y="' + (spotY - 2) + '" text-anchor="end" font-size="9" fill="#475569">現價 ' + spot + '</text>');
    }
    parts.push('<text x="' + left + '" y="' + (height - 6) + '" font-size="9" fill="#94A3B8">金額</text>');
    svg.innerHTML = parts.join('');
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
    box.innerHTML = html;
  }

  function renderSnapshot(snapshot) {
    state.current = snapshot;
    var agg = aggregate(snapshot);
    $('result').hidden = false;
    $('nameLine').textContent = (snapshot.name || '') + ' ' + (snapshot.symbol || '');
    $('spotLine').textContent = (snapshot.currency === 'HKD' ? 'HK$' : '$') + num(snapshot.spot).toFixed(2);
    $('asofLine').innerHTML = '數據時間 <b>' + (snapshot.asOf || '—') + '</b>';
    $('spotAsofLine').innerHTML = snapshot.spotAsOf ? ('現價時間 <b>' + snapshot.spotAsOf + '</b>') : '';
    $('sourceLine').innerHTML = '來源 <b>' + (snapshot.source || '快照') + '</b>';
    $('windowLine').textContent = '匯總到期日距今 ' + (snapshot.windowDays || 40) + ' 日內的合約，合約乘數 ' + (snapshot.multiplier || 100);
    var priceNote = snapshot.priceField === 'last, else mid'
      ? '期權價優先用最後成交價，沒有成交價時改用買賣中間價。'
      : '期權價用最後成交價。';
    $('defLine').textContent = '定義：' + (snapshot.definition || '未平倉 × 期權價 × 合約乘數')
      + '。認購價內為行使價低於現價，認沽價內為行使價高於現價。' + priceNote
      + '未平倉或期權價缺失的合約不計入。';
    renderChips(snapshot.symbol);
    if (!agg.rows.length) {
      $('chartCard').hidden = true;
      setStatus('<strong>未能繪製價格流向</strong>這份快照沒有可用的未平倉或期權價，因此不顯示圖表。', true);
      return;
    }
    setStatus('');
    $('chartCard').hidden = false;
    renderChart(snapshot, agg);
    renderNotes(snapshot, agg);
    $('rangeLine').textContent = '圖上顯示現價上下 35% 內、以及 Put錢最多與 Call錢最多的行使價。金額仍按全部匯總合約計算。';
  }

  function setQuery(symbol) {
    if (!history.replaceState) return;
    var next = symbol ? ('?symbol=' + encodeURIComponent(symbol)) : location.pathname;
    if (history.pushState && location.search !== (symbol ? ('?symbol=' + encodeURIComponent(symbol)) : '')) {
      history.pushState(null, '', next);
    } else {
      history.replaceState(null, '', next);
    }
  }

  function showUnavailable(symbol) {
    state.current = null;
    $('result').hidden = true;
    $('chartCard').hidden = true;
    renderChips('');
    if (!symbol) {
      setStatus('<strong>請輸入股票代號</strong>港股例如 00700，美股例如 NVDA。', true);
      return;
    }
    var known = Object.keys((state.index && state.index.symbols) || {}).join('、') || '暫無';
    setStatus('<strong>未有此代號的期權快照</strong>「' + symbol + '」尚未提供含未平倉與期權價的快照，因此不顯示圖表，也不使用估算數字。目前可查看：' + known + '。', true);
    setQuery(symbol);
  }

  function loadSymbol(raw) {
    var symbol = normalizeSymbol(raw);
    if (!symbol) {
      showUnavailable('');
      return;
    }
    var file = fileFor(symbol);
    setStatus('正在讀取快照…');
    fetch('./data/' + file, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('missing');
      return res.json();
    }).then(function (snapshot) {
      if (!snapshot || !Array.isArray(snapshot.contracts) || !(num(snapshot.spot) > 0)) {
        throw new Error('bad');
      }
      setStatus('');
      renderSnapshot(snapshot);
      $('symbol').value = snapshot.symbol || symbol;
      setQuery(snapshot.symbol || symbol);
    }).catch(function () {
      showUnavailable(symbol);
    });
  }

  function boot() {
    fetch('./data/index.json', { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('index');
      return res.json();
    }).then(function (index) {
      state.index = index || { symbols: {} };
      renderChips('');
      var params = new URLSearchParams(location.search);
      var initial = params.get('symbol') || '00700';
      $('symbol').value = initial;
      loadSymbol(initial);
    }).catch(function () {
      setStatus('<strong>未能讀取快照目錄</strong>價格流向需要 data/index.json。目前沒有可用數據。', true);
    });
  }

  window.addEventListener('popstate', function () {
    var params = new URLSearchParams(location.search);
    var symbol = params.get('symbol') || '00700';
    $('symbol').value = symbol;
    loadSymbol(symbol);
  });
  $('go').addEventListener('click', function () { loadSymbol($('symbol').value); });
  $('symbol').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') loadSymbol($('symbol').value);
  });
  boot();
})();
