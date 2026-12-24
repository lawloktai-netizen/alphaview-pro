/* Browser/Node port of the Expected Price Ruby server (server.rb).
   Same seasonal scan, percentile, and target-card rules. Data comes from
   same-origin tools/data JSON rather than a live Yahoo request. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.ExpectedPriceEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STOCK_CATALOG = [
    { symbol: "0001.HK", name: "長和 CK Hutchison", market: "HKEX", group: "hk" },
    { symbol: "0002.HK", name: "中電控股 CLP", market: "HKEX", group: "hk" },
    { symbol: "0003.HK", name: "香港中華煤氣 HKCG", market: "HKEX", group: "hk" },
    { symbol: "0005.HK", name: "匯豐控股 HSBC", market: "HKEX", group: "hk" },
    { symbol: "0006.HK", name: "電能實業 Power Assets", market: "HKEX", group: "hk" },
    { symbol: "0011.HK", name: "恒生銀行 Hang Seng Bank", market: "HKEX", group: "hk" },
    { symbol: "0012.HK", name: "恒基地產 Henderson Land", market: "HKEX", group: "hk" },
    { symbol: "0016.HK", name: "新鴻基地產 SHKP", market: "HKEX", group: "hk" },
    { symbol: "0020.HK", name: "商湯 SenseTime", market: "HKEX", group: "hk" },
    { symbol: "0027.HK", name: "銀河娛樂 Galaxy Ent", market: "HKEX", group: "hk" },
    { symbol: "0066.HK", name: "港鐵公司 MTR", market: "HKEX", group: "hk" },
    { symbol: "0175.HK", name: "吉利汽車 Geely Auto", market: "HKEX", group: "hk" },
    { symbol: "0241.HK", name: "阿里健康 Ali Health", market: "HKEX", group: "hk" },
    { symbol: "0267.HK", name: "中信股份 CITIC", market: "HKEX", group: "hk" },
    { symbol: "0285.HK", name: "比亞迪電子 BYD Electronic", market: "HKEX", group: "hk" },
    { symbol: "0288.HK", name: "萬洲國際 WH Group", market: "HKEX", group: "hk" },
    { symbol: "0300.HK", name: "美的集團 Midea", market: "HKEX", group: "hk" },
    { symbol: "0384.HK", name: "中國燃氣 China Gas", market: "HKEX", group: "hk" },
    { symbol: "0386.HK", name: "中國石化 Sinopec", market: "HKEX", group: "hk" },
    { symbol: "0388.HK", name: "香港交易所 HKEX", market: "HKEX", group: "hk" },
    { symbol: "0700.HK", name: "騰訊控股 Tencent", market: "HKEX", group: "hk" },
    { symbol: "0857.HK", name: "中國石油 PetroChina", market: "HKEX", group: "hk" },
    { symbol: "0883.HK", name: "中國海洋石油 CNOOC", market: "HKEX", group: "hk" },
    { symbol: "0939.HK", name: "建設銀行 CCB", market: "HKEX", group: "hk" },
    { symbol: "0941.HK", name: "中國移動 China Mobile", market: "HKEX", group: "hk" },
    { symbol: "0981.HK", name: "中芯國際 SMIC", market: "HKEX", group: "hk" },
    { symbol: "1024.HK", name: "快手 Kuaishou", market: "HKEX", group: "hk" },
    { symbol: "1211.HK", name: "比亞迪股份 BYD", market: "HKEX", group: "hk" },
    { symbol: "1299.HK", name: "友邦保險 AIA", market: "HKEX", group: "hk" },
    { symbol: "1398.HK", name: "工商銀行 ICBC", market: "HKEX", group: "hk" },
    { symbol: "1810.HK", name: "小米集團 Xiaomi", market: "HKEX", group: "hk" },
    { symbol: "1928.HK", name: "金沙中國 Sands China", market: "HKEX", group: "hk" },
    { symbol: "2015.HK", name: "理想汽車 Li Auto", market: "HKEX", group: "hk" },
    { symbol: "2020.HK", name: "安踏體育 ANTA Sports", market: "HKEX", group: "hk" },
    { symbol: "2269.HK", name: "藥明生物 WuXi Bio", market: "HKEX", group: "hk" },
    { symbol: "2318.HK", name: "中國平安 Ping An", market: "HKEX", group: "hk" },
    { symbol: "2388.HK", name: "中銀香港 BOC HK", market: "HKEX", group: "hk" },
    { symbol: "2628.HK", name: "中國人壽 China Life", market: "HKEX", group: "hk" },
    { symbol: "2800.HK", name: "盈富基金 Tracker Fund", market: "HKEX", group: "hk" },
    { symbol: "3033.HK", name: "南方恒生科技 CSOP HSTECH", market: "HKEX", group: "hk" },
    { symbol: "3690.HK", name: "美團 Meituan", market: "HKEX", group: "hk" },
    { symbol: "3968.HK", name: "招商銀行 CMB", market: "HKEX", group: "hk" },
    { symbol: "3988.HK", name: "中國銀行 Bank of China", market: "HKEX", group: "hk" },
    { symbol: "9618.HK", name: "京東集團 JD.com", market: "HKEX", group: "hk" },
    { symbol: "9626.HK", name: "嗶哩嗶哩 Bilibili", market: "HKEX", group: "hk" },
    { symbol: "9868.HK", name: "小鵬汽車 XPeng", market: "HKEX", group: "hk" },
    { symbol: "9888.HK", name: "百度集團 Baidu", market: "HKEX", group: "hk" },
    { symbol: "9961.HK", name: "攜程集團 Trip.com", market: "HKEX", group: "hk" },
    { symbol: "9988.HK", name: "阿里巴巴 Alibaba", market: "HKEX", group: "hk" },
    { symbol: "9992.HK", name: "泡泡瑪特 Pop Mart", market: "HKEX", group: "hk" },
    { symbol: "9999.HK", name: "網易 NetEase", market: "HKEX", group: "hk" },
    { symbol: "NVDA", name: "輝達 NVIDIA", market: "NASDAQ", group: "us" },
    { symbol: "AAPL", name: "蘋果 Apple", market: "NASDAQ", group: "us" },
    { symbol: "MSFT", name: "微軟 Microsoft", market: "NASDAQ", group: "us" },
    { symbol: "AMZN", name: "亞馬遜 Amazon", market: "NASDAQ", group: "us" },
    { symbol: "META", name: "Meta Platforms", market: "NASDAQ", group: "us" },
    { symbol: "GOOGL", name: "谷歌 Alphabet", market: "NASDAQ", group: "us" },
    { symbol: "TSLA", name: "特斯拉 Tesla", market: "NASDAQ", group: "us" },
    { symbol: "AVGO", name: "博通 Broadcom", market: "NASDAQ", group: "us" },
    { symbol: "AMD", name: "超微半導體 AMD", market: "NASDAQ", group: "us" },
    { symbol: "MU", name: "美光科技 Micron", market: "NASDAQ", group: "us" },
    { symbol: "INTC", name: "英特爾 Intel", market: "NASDAQ", group: "us" },
    { symbol: "TSM", name: "台積電 TSMC ADR", market: "NYSE", group: "us" },
    { symbol: "ASML", name: "艾司摩爾 ASML", market: "NASDAQ", group: "us" },
    { symbol: "QCOM", name: "高通 Qualcomm", market: "NASDAQ", group: "us" },
    { symbol: "ARM", name: "Arm Holdings", market: "NASDAQ", group: "us" },
    { symbol: "SMCI", name: "美超微 Super Micro", market: "NASDAQ", group: "us" },
    { symbol: "MRVL", name: "邁威爾 Marvell", market: "NASDAQ", group: "us" },
    { symbol: "PLTR", name: "Palantir", market: "NASDAQ", group: "us" },
    { symbol: "NFLX", name: "網飛 Netflix", market: "NASDAQ", group: "us" },
    { symbol: "ORCL", name: "甲骨文 Oracle", market: "NYSE", group: "us" },
    { symbol: "CRM", name: "Salesforce", market: "NYSE", group: "us" },
    { symbol: "PANW", name: "Palo Alto Networks", market: "NASDAQ", group: "us" },
    { symbol: "CRWD", name: "CrowdStrike", market: "NASDAQ", group: "us" },
    { symbol: "DELL", name: "戴爾 Dell Technologies", market: "NYSE", group: "us" },
    { symbol: "MSTR", name: "Strategy (MicroStrategy)", market: "NASDAQ", group: "us" },
    { symbol: "COIN", name: "Coinbase", market: "NASDAQ", group: "us" },
    { symbol: "UBER", name: "Uber Technologies", market: "NYSE", group: "us" },
    { symbol: "SHOP", name: "Shopify", market: "NYSE", group: "us" },
    { symbol: "DIS", name: "迪士尼 Disney", market: "NYSE", group: "us" },
    { symbol: "JPM", name: "摩根大通 JPMorgan", market: "NYSE", group: "us" },
    { symbol: "GS", name: "高盛 Goldman Sachs", market: "NYSE", group: "us" },
    { symbol: "BRK-B", name: "巴郡 Berkshire Hathaway", market: "NYSE", group: "us" },
    { symbol: "BAC", name: "美國銀行 Bank of America", market: "NYSE", group: "us" },
    { symbol: "LLY", name: "禮來 Eli Lilly", market: "NYSE", group: "us" },
    { symbol: "UNH", name: "聯合健康 UnitedHealth", market: "NYSE", group: "us" },
    { symbol: "XOM", name: "埃克森美孚 Exxon Mobil", market: "NYSE", group: "us" },
    { symbol: "WMT", name: "沃爾瑪 Walmart", market: "NYSE", group: "us" },
    { symbol: "COST", name: "好市多 Costco", market: "NASDAQ", group: "us" },
    { symbol: "BABA", name: "阿里巴巴 Alibaba ADR", market: "NYSE", group: "us" },
    { symbol: "PDD", name: "拼多多 PDD Holdings", market: "NASDAQ", group: "us" },
    { symbol: "^HSI", name: "恒生指數 Hang Seng Index", market: "INDEX", group: "index" },
    { symbol: "^HSCE", name: "恒生國企指數 HSCEI", market: "INDEX", group: "index" },
    { symbol: "^GSPC", name: "標普 500 S&P 500", market: "INDEX", group: "index" },
    { symbol: "^NDX", name: "納斯達克 100 Nasdaq 100", market: "INDEX", group: "index" },
    { symbol: "^DJI", name: "道瓊斯工業 Dow Jones", market: "INDEX", group: "index" },
    { symbol: "^VIX", name: "波動率指數 VIX", market: "INDEX", group: "index" },
    { symbol: "SPY", name: "SPDR S&P 500 ETF", market: "ETF", group: "index" },
    { symbol: "QQQ", name: "Invesco QQQ (Nasdaq 100)", market: "ETF", group: "index" },
    { symbol: "IWM", name: "iShares Russell 2000 ETF", market: "ETF", group: "index" },
    { symbol: "DIA", name: "SPDR Dow Jones ETF", market: "ETF", group: "index" },
    { symbol: "TQQQ", name: "ProShares 3x Nasdaq", market: "ETF", group: "index" },
    { symbol: "SOXL", name: "Direxion 3x 半導體", market: "ETF", group: "index" },
    { symbol: "TLT", name: "美國 20 年國債 ETF", market: "ETF", group: "index" },
    { symbol: "GLD", name: "SPDR 黃金 ETF", market: "ETF", group: "index" },
    { symbol: "GC=F", name: "黃金期貨 Gold Futures", market: "FUT", group: "index" },
    { symbol: "BTC-USD", name: "比特幣 Bitcoin USD", market: "CRYPTO", group: "index" },
    { symbol: "ETH-USD", name: "以太坊 Ethereum USD", market: "CRYPTO", group: "index" },
  ];

  const PRESET_SYMBOLS = STOCK_CATALOG.filter((x) => x.group === "hk").slice(0, 18).map((x) => x.symbol);
  const POPULAR_EXTRA_SYMBOLS = STOCK_CATALOG.map((x) => x.symbol);
  const SCREENER_INDICES = ["^HSI", "^HSCE", "^GSPC", "^NDX", "^DJI"];
  const CATALOG_MAP = new Map(STOCK_CATALOG.map((x) => [x.symbol, x]));

  const seriesCache = new Map();
  let indexCache = null;
  let dataBaseUrl = "./data/";

  function setDataBaseUrl(url) {
    dataBaseUrl = url.endsWith("/") ? url : `${url}/`;
    indexCache = null;
    seriesCache.clear();
  }

  function rubyRound(num, digits = 0) {
    if (!Number.isFinite(num)) return num;
    const m = 10 ** digits;
    const sign = num < 0 ? -1 : 1;
    const scaled = Math.abs(num) * m;
    const rounded = Math.floor(scaled + 0.5 + 1e-10);
    return (sign * rounded) / m;
  }

  function normalizeSymbol(raw) {
    let sym = String(raw || "").trim().toUpperCase();
    if (!sym) throw new Error("請輸入股票代號 (Symbol)");
    if (/^\d{1,5}$/.test(sym)) {
      sym = `${String(Number(sym)).padStart(4, "0")}.HK`;
    }
    return sym;
  }

  function bakedFilename(symbol) {
    return `${String(symbol).replace(/\^/g, "_")}.json`;
  }

  function parseIsoDate(str, fieldName) {
    if (str == null || String(str).trim() === "") throw new Error(`請提供 ${fieldName}`);
    const s = String(str).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${fieldName} 日期格式無效：${str}`);
    const [y, m, d] = s.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      throw new Error(`${fieldName} 日期格式無效：${str}`);
    }
    return { y, m, d };
  }

  function dateToInt(d) {
    return d.y * 10000 + d.m * 100 + d.d;
  }

  function isLeap(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  }

  function safeDate(year, month, day) {
    if (month === 2 && day === 29 && !isLeap(year)) return { y: year, m: 2, d: 28 };
    return { y: year, m: month, d: day };
  }

  function formatDate(d) {
    return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }

  function addDays(d, delta) {
    const dt = new Date(Date.UTC(d.y, d.m - 1, d.d + delta));
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function diffDays(start, end) {
    const a = Date.UTC(start.y, start.m - 1, start.d);
    const b = Date.UTC(end.y, end.m - 1, end.d);
    return Math.round((b - a) / 86400000);
  }

  function bsearchFirstGe(dateInts, targetInt) {
    let lo = 0;
    let hi = dateInts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dateInts[mid] >= targetInt) hi = mid;
      else lo = mid + 1;
    }
    return lo < dateInts.length ? lo : null;
  }

  function bsearchLastLe(dateInts, targetInt) {
    let lo = 0;
    let hi = dateInts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dateInts[mid] > targetInt) hi = mid;
      else lo = mid + 1;
    }
    const idx = lo < dateInts.length ? lo : null;
    if (idx == null) return dateInts.length ? dateInts.length - 1 : null;
    if (idx === 0) return null;
    return idx - 1;
  }

  function formatExchangeBadge(symbol, meta) {
    const ex = String((meta && meta.exchangeName) || "");
    if (symbol.endsWith(".HK")) {
      const code = Number(symbol.replace(/\.HK$/i, ""));
      return `HKEX:${code}`;
    }
    const up = ex.toUpperCase();
    let exLabel = ex || "MKT";
    if (["NMS", "NGM", "NCM", "NASDAQ"].includes(up)) exLabel = "NASDAQ";
    else if (["NYQ", "NYSE"].includes(up)) exLabel = "NYSE";
    else if (["PCX", "ASE", "BTS"].includes(up)) exLabel = "US";
    else if (["HKG", "HKEX"].includes(up)) exLabel = "HKEX";
    return `${exLabel}:${symbol}`;
  }

  function buildSeriesStruct(rawPayload) {
    const bars = rawPayload.bars || [];
    const n = bars.length;
    const dates = new Array(n);
    const dateInts = new Array(n);
    const opens = new Array(n);
    const highs = new Array(n);
    const lows = new Array(n);
    const closes = new Array(n);
    const volumes = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const b = bars[i];
      const d = b.date;
      dates[i] = d;
      dateInts[i] = Number(d.slice(0, 4)) * 10000 + Number(d.slice(5, 7)) * 100 + Number(d.slice(8, 10));
      opens[i] = Number(b.open);
      highs[i] = Number(b.high);
      lows[i] = Number(b.low);
      closes[i] = Number(b.close);
      volumes[i] = Number(b.volume || 0);
    }
    return {
      meta: rawPayload.meta || {},
      bars,
      dates,
      dateInts,
      opens,
      highs,
      lows,
      closes,
      volumes,
    };
  }

  function rowsToPayload(symbol, json) {
    const rows = Array.isArray(json) ? json : json && Array.isArray(json.rows) ? json.rows : [];
    const bars = [];
    for (const r of rows) {
      if (!r || r.date == null) continue;
      const o = Number(r.open);
      const h = Number(r.high);
      const l = Number(r.low);
      const c = Number(r.close);
      if (![o, h, l, c].every((v) => Number.isFinite(v) && v > 0)) continue;
      bars.push({
        date: r.date,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: Number(r.volume || 0),
      });
    }
    if (!bars.length) throw new Error(`代號 ${symbol} 沒有有效的日線數據`);
    const metaIn = (json && json.meta) || {};
    const cat = CATALOG_MAP.get(symbol) || {};
    let exchangeName = metaIn.exchangeName || cat.market || "";
    if (symbol.endsWith(".HK") && (!exchangeName || exchangeName === "HKG")) exchangeName = "HKEX";
    return {
      meta: {
        symbol,
        exchangeName,
        currency: metaIn.currency || (symbol.endsWith(".HK") ? "HKD" : "USD"),
        shortName: metaIn.shortName || cat.name || symbol,
        gmtoffset: metaIn.gmtoffset || 0,
        fetched_at: (json && json.asOf) || null,
      },
      bars,
    };
  }

  async function loadIndex() {
    if (indexCache) return indexCache;
    const res = await fetch(`${dataBaseUrl}index.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error("無法載入本地行情索引");
    indexCache = await res.json();
    return indexCache;
  }

  async function fetchSeries(symbol, forceRefresh = false) {
    const sym = normalizeSymbol(symbol);
    if (!forceRefresh && seriesCache.has(sym)) return seriesCache.get(sym);
    const index = await loadIndex();
    const fileName = index[sym] || bakedFilename(sym);
    const res = await fetch(`${dataBaseUrl}${fileName}`, { cache: forceRefresh ? "reload" : "no-cache" });
    if (!res.ok) throw new Error(`無法載入 ${sym} 的本地日線數據`);
    const json = await res.json();
    const payload = rowsToPayload(sym, json);
    const struct = buildSeriesStruct(payload);
    seriesCache.set(sym, struct);
    return struct;
  }

  function computeYears20(series, candStart, candEnd, startPoint) {
    const { dateInts, dates, highs, lows, closes, opens } = series;
    const baseYear = candStart.y;
    const yearSpan = candEnd.y - candStart.y;
    const rows = [];

    for (let y = baseYear - 20; y <= baseYear - 1; y += 1) {
      const projStart = safeDate(y, candStart.m, candStart.d);
      const projEnd = safeDate(y + yearSpan, candEnd.m, candEnd.d);
      const sIdx = bsearchFirstGe(dateInts, dateToInt(projStart));
      const eIdx = bsearchLastLe(dateInts, dateToInt(projEnd));
      if (sIdx == null || eIdx == null || sIdx > eIdx) continue;

      let anchorOpen;
      if (startPoint === "high") anchorOpen = highs[sIdx];
      else if (startPoint === "open") anchorOpen = opens[sIdx];
      else if (startPoint === "close") anchorOpen = closes[sIdx];
      else anchorOpen = lows[sIdx];
      if (anchorOpen <= 0) continue;

      let maxH = -Infinity;
      let maxHIdx = sIdx;
      let minL = Infinity;
      let minLIdx = sIdx;
      for (let i = sIdx; i <= eIdx; i += 1) {
        if (highs[i] > maxH) {
          maxH = highs[i];
          maxHIdx = i;
        }
        if (lows[i] < minL) {
          minL = lows[i];
          minLIdx = i;
        }
      }

      const endClose = closes[eIdx];
      const upVol = (maxH - anchorOpen) / anchorOpen;
      const downVol = (anchorOpen - minL) / anchorOpen;
      let maxVol;
      let maxDir;
      let maxEndIdx;
      if (upVol >= downVol) {
        maxVol = upVol;
        maxDir = "up";
        maxEndIdx = maxHIdx;
      } else {
        maxVol = downVol;
        maxDir = "down";
        maxEndIdx = minLIdx;
      }
      const endVol = (endClose - anchorOpen) / anchorOpen;
      rows.push({
        year: y,
        start_date: formatDate(projStart),
        end_date: formatDate(projEnd),
        start_real: dates[sIdx],
        end_real: dates[eIdx],
        open: rubyRound(anchorOpen, 6),
        high: rubyRound(maxH, 6),
        low: rubyRound(minL, 6),
        close: rubyRound(endClose, 6),
        up_volatility: rubyRound(upVol, 6),
        down_volatility: rubyRound(downVol, 6),
        max_volatility: rubyRound(maxVol, 6),
        end_volatility: rubyRound(endVol, 6),
        high_end_real: dates[maxHIdx],
        low_end_real: dates[minLIdx],
        max_end_real: dates[maxEndIdx],
        max_direction: maxDir,
      });
    }

    const n = rows.length;
    if (n > 0) {
      for (const dir of ["up", "down", "max"]) {
        const volKey = `${dir}_volatility`;
        const pctKey = `${dir}_percent`;
        const sortedIndices = Array.from({ length: n }, (_, idx) => idx).sort((a, b) => {
          if (rows[b][volKey] !== rows[a][volKey]) return rows[b][volKey] - rows[a][volKey];
          return rows[b].year - rows[a].year;
        });
        sortedIndices.forEach((rowIdx, rank0) => {
          let pct = rubyRound(((rank0 + 1) / n) * 100, 2);
          if (Math.abs(pct - Math.trunc(pct)) < 1e-9) pct = Math.trunc(pct);
          rows[rowIdx][pctKey] = pct;
        });
      }
    }

    rows.sort((a, b) => (a.start_real < b.start_real ? 1 : a.start_real > b.start_real ? -1 : 0));
    return rows;
  }

  function evaluateTargetCard(series, direction, candStart, candEnd, startPoint, percent, yearsRows) {
    const n = yearsRows.length;
    if (n === 0) throw new Error("歷史樣本不足（0 年），無法計算波幅機率");

    const volKey = `${direction}_volatility`;
    const sortedVols = yearsRows.map((r) => r[volKey]).sort((a, b) => b - a);
    let k = rubyRound((Number(percent) / 100) * n);
    if (k < 1) k = 1;
    if (k > n) k = n;
    const volatility = sortedVols[k - 1];

    const { dateInts, dates, highs, lows, opens, closes } = series;
    let sIdx = bsearchFirstGe(dateInts, dateToInt(candStart));
    let eIdx = bsearchLastLe(dateInts, dateToInt(candEnd));
    const latestIdx = dates.length - 1;
    const latestDate = dates[latestIdx];

    if (sIdx == null) {
      return {
        direction,
        start_date: formatDate(candStart),
        end_date: formatDate(candEnd),
        start_date_real: null,
        end_date_real: null,
        start_point: startPoint,
        percent,
        total_years: n,
        volatility: rubyRound(volatility, 6),
        start_price: null,
        is_future: true,
        pips: null,
        target: {},
        high_price: null,
        low_price: null,
        high_price_1st: null,
        low_price_1st: null,
        bingo_1st: false,
        bingo: false,
        first_hit_date: null,
        hit_direction: null,
        status: "pending",
        actual_move_pct: null,
        window_days: diffDays(candStart, candEnd),
        latest_bar_date: latestDate,
      };
    }

    if (eIdx == null || eIdx > latestIdx) eIdx = latestIdx;
    if (eIdx < sIdx) eIdx = sIdx;

    let startPrice;
    if (startPoint === "high") startPrice = highs[sIdx];
    else if (startPoint === "open") startPrice = opens[sIdx];
    else if (startPoint === "close") startPrice = closes[sIdx];
    else startPrice = lows[sIdx];

    const pips = rubyRound(startPrice * volatility, 6);
    const target = {};
    const targetUp = rubyRound(startPrice + pips, 6);
    const targetDown = rubyRound(startPrice - pips, 6);
    if (direction === "up" || direction === "max") target.up = targetUp;
    if (direction === "down" || direction === "max") target.down = targetDown;

    const highPrice1st = highs[sIdx];
    const lowPrice1st = lows[sIdx];
    let highPrice = -Infinity;
    let lowPrice = Infinity;
    let firstHitDate = null;
    let hitDirection = null;
    let bingo1st = false;
    let bingo = false;

    for (let i = sIdx; i <= eIdx; i += 1) {
      const h = highs[i];
      const l = lows[i];
      if (h > highPrice) highPrice = h;
      if (l < lowPrice) lowPrice = l;
      if (!bingo) {
        const hitUp = (direction === "up" || direction === "max") && h >= targetUp - 1e-9;
        const hitDn = (direction === "down" || direction === "max") && l <= targetDown + 1e-9;
        if (hitUp || hitDn) {
          bingo = true;
          bingo1st = i === sIdx;
          firstHitDate = dates[i];
          hitDirection = hitUp && hitDn ? "both" : hitUp ? "up" : "down";
        }
      }
    }

    const windowEnded = dateToInt(candEnd) <= dateInts[latestIdx];
    let status = "lose";
    if (bingo1st) status = "instant_win";
    else if (bingo) status = "win";
    else if (!windowEnded) status = "in_progress";

    const actualUp = ((highPrice - startPrice) / startPrice) * 100;
    const actualDn = ((startPrice - lowPrice) / startPrice) * 100;
    let actualMove = Math.max(actualUp, actualDn);
    if (direction === "up") actualMove = actualUp;
    else if (direction === "down") actualMove = actualDn;

    return {
      direction,
      start_date: formatDate(candStart),
      end_date: formatDate(candEnd),
      start_date_real: dates[sIdx],
      end_date_real: dates[eIdx],
      start_point: startPoint,
      percent,
      total_years: n,
      volatility: rubyRound(volatility, 6),
      start_price: rubyRound(startPrice, 6),
      is_future: false,
      pips,
      target,
      high_price: rubyRound(highPrice, 6),
      low_price: rubyRound(lowPrice, 6),
      high_price_1st: rubyRound(highPrice1st, 6),
      low_price_1st: rubyRound(lowPrice1st, 6),
      bingo_1st: bingo1st,
      bingo,
      first_hit_date: firstHitDate,
      hit_direction: hitDirection,
      status,
      actual_move_pct: rubyRound(actualMove, 4),
      window_days: diffDays(candStart, candEnd),
      latest_bar_date: latestDate,
    };
  }

  function pctValOf(arr, percent) {
    const cnt = arr.length;
    if (cnt === 0) return -1;
    let k = rubyRound((Number(percent) / 100) * cnt);
    if (k < 1) k = 1;
    if (k > cnt) k = cnt;
    const sorted = arr.slice().sort((a, b) => a - b);
    return sorted[cnt - k];
  }

  function scanBestWindows(series, reqStart, reqEnd, percent, mode) {
    const totalDays = diffDays(reqStart, reqEnd);
    const { dateInts, opens, highs, lows, closes } = series;
    const baseYear = reqStart.y;

    if (mode === "exact" || totalDays <= 1) {
      const lowRows = computeYears20(series, reqStart, reqEnd, "low");
      const highRows = computeYears20(series, reqStart, reqEnd, "high");
      if (!lowRows.length && !highRows.length) throw new Error("該股票於此時段沒有足夠的歷史數據（0 年）");
      const upCard = evaluateTargetCard(series, "up", reqStart, reqEnd, "low", percent, lowRows);
      const downCard = evaluateTargetCard(series, "down", reqStart, reqEnd, "high", percent, highRows);
      const maxLowCard = evaluateTargetCard(series, "max", reqStart, reqEnd, "low", percent, lowRows);
      const maxHighCard = evaluateTargetCard(series, "max", reqStart, reqEnd, "high", percent, highRows);
      const maxCard = maxLowCard.volatility >= maxHighCard.volatility ? maxLowCard : maxHighCard;
      return { up: upCard, down: downCard, max: maxCard };
    }

    const numOffsets = totalDays + 1;
    const calDates = Array.from({ length: numOffsets }, (_, d) => addDays(reqStart, d));
    const yearsList = [];
    for (let y = baseYear - 20; y <= baseYear - 1; y += 1) yearsList.push(y);

    const yearData = [];
    for (const y of yearsList) {
      const fGe = new Array(numOffsets);
      const lLe = new Array(numOffsets);
      let validAny = false;
      const d0 = safeDate(y, reqStart.m, reqStart.d);
      const p = bsearchFirstGe(dateInts, dateToInt(d0));
      if (p == null) continue;
      const dLast = safeDate(y + (reqEnd.y - reqStart.y), reqEnd.m, reqEnd.d);
      const pEnd = bsearchLastLe(dateInts, dateToInt(dLast));
      if (pEnd == null || p > pEnd) continue;

      let curGe = p;
      let curLe = p > 0 ? p - 1 : -1;
      const maxI = dateInts.length;
      for (let d = 0; d <= totalDays; d += 1) {
        const cd = calDates[d];
        const proj = safeDate(y + (cd.y - baseYear), cd.m, cd.d);
        const pint = dateToInt(proj);
        while (curGe < maxI && dateInts[curGe] < pint) curGe += 1;
        fGe[d] = curGe < maxI ? curGe : null;
        while (curLe + 1 < maxI && dateInts[curLe + 1] <= pint) curLe += 1;
        lLe[d] = curLe >= 0 ? curLe : null;
        if (fGe[d] != null && lLe[d] != null && fGe[d] <= lLe[d]) validAny = true;
      }
      if (!validAny) continue;

      const endIdxFinal = lLe[totalDays];
      const sufMaxH = new Array(numOffsets);
      const sufMinL = new Array(numOffsets);
      if (endIdxFinal != null) {
        const startBar0 = fGe[0];
        if (startBar0 != null && startBar0 <= endIdxFinal) {
          const barLen = endIdxFinal - startBar0 + 1;
          const bSmax = new Array(barLen);
          const bSmin = new Array(barLen);
          let mh = -Infinity;
          let ml = Infinity;
          for (let idx = endIdxFinal; idx >= startBar0; idx -= 1) {
            if (highs[idx] > mh) mh = highs[idx];
            if (lows[idx] < ml) ml = lows[idx];
            bSmax[idx - startBar0] = mh;
            bSmin[idx - startBar0] = ml;
          }
          for (let d = 0; d <= totalDays; d += 1) {
            const si = fGe[d];
            if (si != null && si >= startBar0 && si <= endIdxFinal) {
              sufMaxH[d] = bSmax[si - startBar0];
              sufMinL[d] = bSmin[si - startBar0];
            }
          }
        }
      }
      yearData.push([fGe, lLe, sufMaxH, sufMinL]);
    }

    const nYears = yearData.length;
    if (nYears === 0) throw new Error("該股票於此時段沒有足夠的歷史數據（0 年）");

    function findEarliestEnd(dir, s, sp, targetVol) {
      const curMh = new Array(nYears);
      const curMl = new Array(nYears);
      const curPtr = new Array(nYears);
      const anchors = new Array(nYears);
      const validY = new Array(nYears).fill(false);
      for (let yi = 0; yi < nYears; yi += 1) {
        const si = yearData[yi][0][s];
        if (si == null) continue;
        let a;
        if (sp === "high") a = highs[si];
        else if (sp === "open") a = opens[si];
        else if (sp === "close") a = closes[si];
        else a = lows[si];
        if (a <= 0) continue;
        validY[yi] = true;
        anchors[yi] = a;
        curMh[yi] = highs[si];
        curMl[yi] = lows[si];
        curPtr[yi] = si;
      }
      for (let e = s + 1; e <= totalDays; e += 1) {
        const vals = [];
        for (let yi = 0; yi < nYears; yi += 1) {
          if (!validY[yi]) continue;
          const ei = yearData[yi][1][e];
          if (ei == null || ei < curPtr[yi]) continue;
          let p = curPtr[yi] + 1;
          let mh = curMh[yi];
          let ml = curMl[yi];
          while (p <= ei) {
            if (highs[p] > mh) mh = highs[p];
            if (lows[p] < ml) ml = lows[p];
            p += 1;
          }
          curMh[yi] = mh;
          curMl[yi] = ml;
          curPtr[yi] = ei;
          const a = anchors[yi];
          let v;
          if (dir === "up") v = (mh - a) / a;
          else if (dir === "down") v = (a - ml) / a;
          else {
            const uv = (mh - a) / a;
            const dv = (a - ml) / a;
            v = uv >= dv ? uv : dv;
          }
          vals.push(v);
        }
        if (vals.length) {
          const pv = rubyRound(pctValOf(vals, percent), 6);
          if (pv >= targetVol - 1e-9) return e;
        }
      }
      return totalDays;
    }

    const spOrder = {
      up: ["low", "open", "close", "high"],
      down: ["high", "close", "open", "low"],
      max: ["low", "high", "open", "close"],
    };
    const best = {
      up: { vol: -1, e: totalDays + 1, spRank: 99, s: totalDays + 1, sp: "low" },
      down: { vol: -1, e: totalDays + 1, spRank: 99, s: totalDays + 1, sp: "high" },
      max: { vol: -1, e: totalDays + 1, spRank: 99, s: totalDays + 1, sp: "low" },
    };
    const candLists = { up: [], down: [], max: [] };
    const maxVolFound = { up: -1, down: -1, max: -1 };

    for (let s = 0; s <= totalDays - 1; s += 1) {
      for (const sp of ["low", "high", "open", "close"]) {
        const valsUp = [];
        const valsDn = [];
        const valsMx = [];
        for (let yi = 0; yi < nYears; yi += 1) {
          const si = yearData[yi][0][s];
          if (si == null) continue;
          const mh = yearData[yi][2][s];
          const ml = yearData[yi][3][s];
          if (mh == null || ml == null) continue;
          let a;
          if (sp === "high") a = highs[si];
          else if (sp === "open") a = opens[si];
          else if (sp === "close") a = closes[si];
          else a = lows[si];
          if (a <= 0) continue;
          const uv = (mh - a) / a;
          const dv = (a - ml) / a;
          valsUp.push(uv);
          valsDn.push(dv);
          valsMx.push(uv >= dv ? uv : dv);
        }
        if (!valsUp.length) continue;
        for (const [dir, arr] of [
          ["up", valsUp],
          ["down", valsDn],
          ["max", valsMx],
        ]) {
          const v = rubyRound(pctValOf(arr, percent), 6);
          if (v > maxVolFound[dir] + 1e-9) {
            maxVolFound[dir] = v;
            candLists[dir] = [[s, sp, v]];
          } else if (Math.abs(v - maxVolFound[dir]) <= 1e-9) {
            candLists[dir].push([s, sp, v]);
          }
        }
      }
    }

    for (const dir of ["up", "down", "max"]) {
      const order = spOrder[dir];
      for (const [s, sp, v] of candLists[dir]) {
        const eOpt = mode === "max_vol" ? totalDays : findEarliestEnd(dir, s, sp, v);
        const spRank = order.indexOf(sp);
        const b = best[dir];
        const better =
          v > b.vol + 1e-9 ||
          (Math.abs(v - b.vol) <= 1e-9 &&
            (eOpt < b.e || (eOpt === b.e && spRank < b.spRank) || (eOpt === b.e && spRank === b.spRank && s < b.s)));
        if (better) best[dir] = { vol: v, e: eOpt, spRank, s, sp };
      }
    }

    const result = {};
    for (const dir of ["up", "down", "max"]) {
      const b = best[dir];
      const cs = calDates[b.s];
      const ce = calDates[b.e];
      const rows = computeYears20(series, cs, ce, b.sp);
      result[dir] = evaluateTargetCard(series, dir, cs, ce, b.sp, percent, rows);
    }
    return result;
  }

  function computeAvailablePercents(series, reqStart, reqEnd) {
    const rows = computeYears20(series, reqStart, reqEnd, "low");
    const n = rows.length;
    if (n <= 0) return [100];
    const out = [];
    for (let k = n; k >= 1; k -= 1) {
      let pct = rubyRound((k / n) * 100, 2);
      if (Math.abs(pct - Math.trunc(pct)) < 1e-9) pct = Math.trunc(pct);
      if (!out.includes(pct)) out.push(pct);
    }
    return out;
  }

  function symbolsPayload() {
    return {
      symbols: PRESET_SYMBOLS,
      popular: POPULAR_EXTRA_SYMBOLS,
      catalog: STOCK_CATALOG,
    };
  }

  function searchCatalog(query) {
    const q = String(query || "").trim();
    if (!q) return { query: q, results: [] };
    const up = q.toUpperCase();
    const paddedHk = /^\d{1,5}$/.test(up) ? `${String(Number(up)).padStart(4, "0")}.HK` : null;
    const results = STOCK_CATALOG.filter((item) => {
      const sym = item.symbol.toUpperCase();
      const nm = String(item.name || "").toUpperCase();
      return sym.includes(up) || nm.includes(up) || (paddedHk && sym.includes(paddedHk));
    }).map((item) => ({
      symbol: item.symbol,
      name: item.name,
      market: item.market,
      group: item.group,
    }));
    return { query: q, results };
  }

  async function expectedPrice(params) {
    const t0 = Date.now();
    const symbol = normalizeSymbol(params.symbol);
    const reqStart = parseIsoDate(params.start_date, "Start Date");
    const reqEnd = parseIsoDate(params.end_date, "End Date");
    const days = diffDays(reqStart, reqEnd);
    if (days < 1) throw new Error("End Date 必須晚於 Start Date");
    if (days > 180) throw new Error(`日期區間最多 180 天（現 ${days} 天）`);
    let percent = Number(params.percent);
    let mode = String(params.mode || "auto");
    if (!["auto", "max_vol", "exact"].includes(mode)) mode = "auto";
    const cold = String(params.cold_recompute) === "true";
    const series = await fetchSeries(symbol, cold);

    if (!(percent > 0)) {
      return {
        elapsed_ms: rubyRound(Date.now() - t0, 2),
        symbol,
        meta: series.meta,
        exchange_badge: formatExchangeBadge(symbol, series.meta),
        start_date: formatDate(reqStart),
        end_date: formatDate(reqEnd),
        days,
        percents: computeAvailablePercents(series, reqStart, reqEnd),
        latest_bar_date: series.dates[series.dates.length - 1],
        total_bars: series.bars.length,
      };
    }

    const cards = scanBestWindows(series, reqStart, reqEnd, percent, mode);
    return {
      elapsed_ms: rubyRound(Date.now() - t0, 2),
      symbol,
      meta: series.meta,
      exchange_badge: formatExchangeBadge(symbol, series.meta),
      start_date: formatDate(reqStart),
      end_date: formatDate(reqEnd),
      days,
      percent,
      mode,
      head: 1,
      directions: ["up", "down", "max"],
      end_date_real_cap: "min",
      latest_bar_date: series.dates[series.dates.length - 1],
      up: cards.up,
      down: cards.down,
      max: cards.max,
    };
  }

  async function years20(params) {
    const t0 = Date.now();
    const symbol = normalizeSymbol(params.symbol);
    const candStart = parseIsoDate(params.start_date, "Start Date");
    const candEnd = parseIsoDate(params.end_date, "End Date");
    let startPoint = String(params.start_point || "low").toLowerCase();
    if (!["low", "high", "open", "close"].includes(startPoint)) startPoint = "low";
    const cold = String(params.cold_recompute) === "true";
    const series = await fetchSeries(symbol, cold);
    const rows = computeYears20(series, candStart, candEnd, startPoint);
    return {
      elapsed_ms: rubyRound(Date.now() - t0, 2),
      symbol,
      start_date: formatDate(candStart),
      end_date: formatDate(candEnd),
      start_point: startPoint,
      total_years: rows.length,
      rows,
    };
  }

  async function history(symbolRaw, params) {
    const t0 = Date.now();
    const symbol = normalizeSymbol(symbolRaw);
    const series = await fetchSeries(symbol, false);
    const today = new Date();
    const todayDate = { y: today.getFullYear(), m: today.getMonth() + 1, d: today.getDate() };
    const reqStart = params.start_date ? parseIsoDate(params.start_date, "start_date") : addDays(todayDate, -120);
    const reqEnd = params.end_date ? parseIsoDate(params.end_date, "end_date") : todayDate;
    const sIdx = bsearchFirstGe(series.dateInts, dateToInt(reqStart));
    const eIdx = bsearchLastLe(series.dateInts, dateToInt(reqEnd));
    const sliced = sIdx != null && eIdx != null && sIdx <= eIdx ? series.bars.slice(sIdx, eIdx + 1) : [];
    return {
      elapsed_ms: rubyRound(Date.now() - t0, 2),
      symbol,
      exchange_badge: formatExchangeBadge(symbol, series.meta),
      meta: series.meta,
      start_date: formatDate(reqStart),
      end_date: formatDate(reqEnd),
      count: sliced.length,
      bars: sliced,
    };
  }

  async function screener(params) {
    const t0 = Date.now();
    const reqStart = parseIsoDate(params.start_date, "Start Date");
    const reqEnd = parseIsoDate(params.end_date, "End Date");
    const days = diffDays(reqStart, reqEnd);
    if (days < 1) throw new Error("End Date 必須晚於 Start Date");
    if (days > 180) throw new Error(`日期區間最多 180 天（現 ${days} 天）`);
    let percent = Number(params.percent);
    if (!(percent > 0) || percent > 100) percent = 80;
    let mode = String(params.mode || "auto");
    if (!["auto", "max_vol", "exact"].includes(mode)) mode = "auto";
    let rankBy = String(params.rank_by || "volume");
    if (!["volume", "turnover"].includes(rankBy)) rankBy = "volume";
    const cold = String(params.cold_recompute) === "true";

    const hkPool = STOCK_CATALOG.filter((x) => x.group === "hk").map((x) => x.symbol);
    const usPool = STOCK_CATALOG.filter((x) => x.group === "us").map((x) => x.symbol);
    const allSyms = [...SCREENER_INDICES, ...hkPool, ...usPool];

    const loaded = {};
    await Promise.all(
      allSyms.map(async (sym) => {
        try {
          loaded[sym] = await fetchSeries(sym, cold);
        } catch (err) {
          loaded[sym] = null;
        }
      })
    );

    const quotes = {};
    for (const sym of allSyms) {
      const series = loaded[sym];
      if (!series) continue;
      const last = series.bars[series.bars.length - 1] || {};
      const px = Number(last.close || 0);
      const vol = Number(last.volume || 0);
      quotes[sym] = {
        symbol: sym,
        price: rubyRound(px, 4),
        volume: vol,
        turnover: rubyRound(px * vol, 2),
        change_pct: 0,
        currency: series.meta.currency || (sym.endsWith(".HK") ? "HKD" : "USD"),
      };
    }

    const metricKey = rankBy === "turnover" ? "turnover" : "volume";
    const hkTop10 = hkPool
      .slice()
      .sort((a, b) => Number((quotes[b] && quotes[b][metricKey]) || 0) - Number((quotes[a] && quotes[a][metricKey]) || 0))
      .slice(0, 10);
    const usTop10 = usPool
      .slice()
      .sort((a, b) => Number((quotes[b] && quotes[b][metricKey]) || 0) - Number((quotes[a] && quotes[a][metricKey]) || 0))
      .slice(0, 10);

    function buildEntry(sym, rankNum) {
      const series = loaded[sym];
      if (!series) return null;
      try {
        const cards = scanBestWindows(series, reqStart, reqEnd, percent, mode);
        const q = quotes[sym] || {};
        const cat = CATALOG_MAP.get(sym) || {};
        const latestBar = series.bars[series.bars.length - 1] || {};
        const px = q.price > 0 ? q.price : Number(latestBar.close || 0);
        const vol = q.volume > 0 ? q.volume : Number(latestBar.volume || 0);
        return {
          rank: rankNum,
          symbol: sym,
          name: cat.name || series.meta.shortName || sym,
          market: cat.market || series.meta.exchangeName || "",
          exchange_badge: formatExchangeBadge(sym, series.meta),
          currency: q.currency || series.meta.currency || "",
          price: rubyRound(px, 4),
          change_pct: rubyRound(Number(q.change_pct || 0), 2),
          volume: vol,
          turnover: rubyRound(px * vol, 2),
          latest_bar_date: series.dates[series.dates.length - 1],
          up: cards.up,
          down: cards.down,
          max: cards.max,
        };
      } catch (err) {
        return null;
      }
    }

    return {
      elapsed_ms: rubyRound(Date.now() - t0, 2),
      start_date: formatDate(reqStart),
      end_date: formatDate(reqEnd),
      days,
      percent,
      mode,
      rank_by: rankBy,
      indices: SCREENER_INDICES.map((s, i) => buildEntry(s, i + 1)).filter(Boolean),
      hk_top10: hkTop10.map((s, i) => buildEntry(s, i + 1)).filter(Boolean),
      us_top10: usTop10.map((s, i) => buildEntry(s, i + 1)).filter(Boolean),
    };
  }

  return {
    STOCK_CATALOG,
    setDataBaseUrl,
    normalizeSymbol,
    symbolsPayload,
    searchCatalog,
    expectedPrice,
    years20,
    history,
    screener,
    fetchSeries,
    scanBestWindows,
    computeYears20,
    buildSeriesStruct,
    rowsToPayload,
  };
});
