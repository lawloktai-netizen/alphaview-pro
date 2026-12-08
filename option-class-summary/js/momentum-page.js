const SCREEN_API = "https://momentum-api.dicsal.workers.dev/api/screen";
const QUOTES_API = "https://momentum-api.dicsal.workers.dev/api/quotes";
const UNIVERSE_URL = "/alphaview-pro/option-class-summary/data/universe-518.json";
const CHUNK = 15;
const QUOTE_MS = 60000;
const EXTREME_6M = 200;

const STATE_LABEL = {
  strong: "強動能",
  medium: "中等動能",
  flat: "弱動能／橫行",
  weak: "轉弱／回調",
};

const KEYS = ["w_sma30", "w_cross", "w_rsi", "d_stack", "d_expand", "liq_active"];
const TREND = ["w_sma30", "w_cross", "w_rsi", "d_stack", "d_expand"];
const STORAGE = "option-class-summary-momentum-v1";

const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function etNow() {
  try {
    return new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  } catch (_) {
    return new Date();
  }
}

function etMins(d) {
  return d.getHours() * 60 + d.getMinutes();
}

function usSessionClock() {
  const e = etNow();
  const d = e.getDay();
  if (d < 1 || d > 5) return "closed";
  const mins = etMins(e);
  if (mins >= 4 * 60 && mins < 9 * 60 + 30) return "pre";
  if (mins >= 9 * 60 + 30 && mins < 16 * 60) return "regular";
  if (mins >= 16 * 60 && mins <= 20 * 60) return "post";
  return "closed";
}

function isUsRegularHours() {
  return usSessionClock() === "regular";
}

function isUsQuoteWindow() {
  const s = usSessionClock();
  return s === "pre" || s === "regular" || s === "post";
}

function etPartsFromUnix(sec) {
  if (sec == null || !Number.isFinite(Number(sec))) return null;
  try {
    const d = new Date(Number(sec) * 1000);
    if (Number.isNaN(d.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const g = Object.fromEntries(parts.filter((x) => x.type !== "literal").map((x) => [x.type, x.value]));
    return { h: Number(g.hour), m: Number(g.minute), s: Number(g.second), day: `${g.year}-${g.month}-${g.day}` };
  } catch (_) {
    return null;
  }
}

function isPreQuoteTime(part) {
  if (!part) return false;
  const mins = part.h * 60 + part.m;
  return mins >= 4 * 60 && mins < 9 * 60 + 30;
}

function isPostQuoteTime(part) {
  if (!part) return false;
  const mins = part.h * 60 + part.m + (part.s || 0) / 60;
  return mins > 16 * 60 && mins <= 20 * 60;
}

function sessionLabel(sess) {
  return { pre: "盤前", regular: "正市", post: "盤後" }[sess] || "";
}

function clearLive(row) {
  row.livePrice = null;
  row.liveChange = null;
  row.liveSession = null;
  row.liveAt = null;
}

function formatHk(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const g = Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
  return `${g.year}年${Number(g.month)}月${Number(g.day)}日 ${g.hour}:${g.minute}:${g.second}（Asia/Hong_Kong）`;
}

function etCloseOn(asOf) {
  for (const off of ["-04:00", "-05:00"]) {
    const d = new Date(`${asOf}T16:00:00${off}`);
    if (Number.isNaN(d.getTime())) continue;
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const g = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    if (`${g.year}-${g.month}-${g.day}` === asOf && Number(g.hour) === 16) return d;
  }
  return null;
}

function snapshotAsOfText(asOf) {
  if (!asOf || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
    return "收市快照數據日未能核實。";
  }
  const close = etCloseOn(asOf);
  const approxFull = close ? formatHk(close) : "";
  return `收市快照數據日 ${asOf}（美股常規時段收市）。約對應 ${approxFull || "翌日早上"} 前後；本 API 只提供日期，精確到分鐘未能核實。時區標示為 Asia/Hong_Kong。`;
}

function pct(v) {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  const n = Number(v);
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

function px(v) {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  return `$${Number(v).toFixed(2)}`;
}

function cls(v) {
  if (v == null || !Number.isFinite(Number(v))) return "neu";
  if (Number(v) > 0) return "pos";
  if (Number(v) < 0) return "neg";
  return "neu";
}

function flagsFor(row, snap) {
  const flags = [];
  if (!snap || snap.missing) flags.push("歷史不足");
  if (snap && (snap.r3m == null || snap.r6m == null) && !snap.missing) flags.push("未能核實");
  if (snap && snap.r6m != null && Math.abs(Number(snap.r6m)) >= EXTREME_6M) flags.push("未能核實");
  if (["ECHO", "HONA", "SPCX", "VYLR"].includes(row.ticker) && !flags.length) flags.push("未能核實");
  // uniquify while keeping order
  return [...new Set(flags)];
}

const state = {
  universe: [],
  rows: [],
  bench: {},
  asOf: "",
  screenCount: null,
  screenRows: 0,
  failed: [],
  filterState: "all",
  filterIndex: "all",
  query: "",
  quotesAt: null,
  quoteSession: null,
  quoteTimer: null,
  sortKey: "",
  sortDir: "desc",
};

function merge(universe, payload) {
  const byTicker = new Map();
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  rows.forEach((r) => {
    if (r && r.ticker) byTicker.set(r.ticker, r);
  });
  const bench = payload?.bench || {};
  const spy = byTicker.get("SPY") || {};
  const qqq = byTicker.get("QQQ") || {};
  state.bench = {
    spyR3m: spy.r3m ?? bench.r3m,
    spyR6m: spy.r6m ?? bench.r6m,
    qqqR3m: qqq.r3m ?? bench.qqq_r3m,
    qqqR6m: qqq.r6m ?? bench.qqq_r6m,
  };
  state.asOf = payload?.asOf || payload?.as_of || "";
  state.screenCount = payload?.count ?? null;
  state.screenRows = rows.length;
  state.failed = Array.isArray(payload?.failed) ? payload.failed : [];

  state.rows = universe.map((u) => {
    const snap = byTicker.get(u.ticker);
    const missing = !snap;
    const rec = {
      ticker: u.ticker,
      name: u.name || "",
      sp500: !!u.sp500,
      ndx: !!u.ndx,
      dji: !!u.dji,
      state: snap && snap.state ? snap.state : "",
      r3m: snap && snap.r3m != null ? Number(snap.r3m) : null,
      r6m: snap && snap.r6m != null ? Number(snap.r6m) : null,
      price: snap && snap.price != null ? Number(snap.price) : null,
      sma50: snap && snap.sma50 != null ? Number(snap.sma50) : null,
      sma200: snap && snap.sma200 != null ? Number(snap.sma200) : null,
      score: snap && snap.score != null ? snap.score : null,
      livePrice: null,
      liveChange: null,
      missing,
    };
    rec.notes = flagsFor(u, { ...rec, missing });
    return rec;
  });
}

function visibleRows() {
  const q = state.query.trim().toUpperCase();
  return state.rows.filter((r) => {
    if (state.filterState === "unverified") {
      if (!r.notes.length && r.state) return false;
    } else if (state.filterState !== "all") {
      if (r.state !== state.filterState) return false;
    }
    if (state.filterIndex === "sp500" && !r.sp500) return false;
    if (state.filterIndex === "ndx" && !r.ndx) return false;
    if (state.filterIndex === "dji" && !r.dji) return false;
    if (q && !(r.ticker.toUpperCase().includes(q) || (r.name || "").toUpperCase().includes(q))) return false;
    return true;
  });
}

function indexPills(r) {
  const bits = [];
  if (r.sp500) bits.push("標普");
  if (r.ndx) bits.push("納指");
  if (r.dji) bits.push("道指");
  return bits.length ? bits.map((b) => `<span class="pill">${escapeHtml(b)}</span>`).join("") : "—";
}

function renderKpis() {
  const box = $("mom-kpis");
  const counts = { strong: 0, medium: 0, flat: 0, weak: 0, unverified: 0 };
  state.rows.forEach((r) => {
    if (counts[r.state] != null) counts[r.state] += 1;
    if (r.notes.length || !r.state) counts.unverified += 1;
  });
  const b = state.bench;
  box.hidden = false;
  box.innerHTML = [
    `<div><i>宇宙</i><b>${state.universe.length}</b></div>`,
    `<div><i>快照列</i><b>${state.screenRows}${state.screenCount != null ? `（count ${state.screenCount}）` : ""}</b></div>`,
    `<div><i>強</i><b>${counts.strong}</b></div>`,
    `<div><i>中</i><b>${counts.medium}</b></div>`,
    `<div><i>橫</i><b>${counts.flat}</b></div>`,
    `<div><i>弱</i><b>${counts.weak}</b></div>`,
    `<div><i>未能核實／不足</i><b>${counts.unverified}</b></div>`,
    `<div><i>SPY 3M／6M</i><b class="${cls(b.spyR3m)}">${pct(b.spyR3m)}</b> <b class="${cls(b.spyR6m)}">${pct(b.spyR6m)}</b></div>`,
    `<div><i>QQQ 3M／6M</i><b class="${cls(b.qqqR3m)}">${pct(b.qqqR3m)}</b> <b class="${cls(b.qqqR6m)}">${pct(b.qqqR6m)}</b></div>`,
  ].join("");
}

function latestLiveAt(sess) {
  let latest = null;
  for (const r of state.rows) {
    if (r.liveSession === sess && r.liveAt instanceof Date && !Number.isNaN(r.liveAt.getTime())) {
      if (!latest || r.liveAt > latest) latest = r.liveAt;
    }
  }
  return latest;
}

function renderStamp() {
  const el = $("mom-stamp");
  const snap = snapshotAsOfText(state.asOf);
  const clock = usSessionClock();
  const verified = state.rows.some((r) => r.liveSession === clock && r.livePrice != null);
  const asOf = latestLiveAt(clock) || state.quotesAt;
  let live;
  if (clock === "regular") {
    live = asOf
      ? `正市現價覆蓋時間 ${formatHk(asOf)}。只改最新價與當日漲跌（相對前收），未重算均線或月回報。`
      : "美股正市（週一至五 09:30–16:00 America/New_York）內，將分批更新最新價與當日漲跌。";
  } else if (clock === "pre") {
    if (verified && asOf) {
      live = `盤前報價時間 ${formatHk(asOf)}。現價欄顯示盤前最後價，當日為相對前收；與收市快照、正市收市價分開。未核實的列顯示 —。未重算均線或月回報。`;
    } else if (state.quotesAt) {
      live = "現在是美股盤前（週一至五 04:00–09:30 America/New_York），但盤前報價未能核實。現價欄不套用正市收市價，當日顯示 —。";
    } else {
      live = "美股盤前（週一至五 04:00–09:30 America/New_York）內，將分批更新盤前最後價與相對前收漲跌。";
    }
  } else if (clock === "post") {
    if (verified && asOf) {
      live = `盤後報價時間 ${formatHk(asOf)}。現價欄顯示盤後最後價，當日為相對前收；與收市快照、正市收市價分開。未核實的列顯示 —。未重算均線或月回報。`;
    } else if (state.quotesAt) {
      live = "現在是美股盤後（週一至五 16:00–20:00 America/New_York），但盤後報價未能核實。現價欄不套用正市收市價，當日顯示 —。";
    } else {
      live = "美股盤後（週一至五 16:00–20:00 America/New_York）內，將分批更新盤後最後價與相對前收漲跌。";
    }
  } else {
    live = "現價：現在不是美股盤前（04:00–09:30）、正市（09:30–16:00）或盤後（16:00–20:00）時段（America/New_York，週一至五），本頁不呼叫即時報價。";
  }
  el.innerHTML = `<p>${escapeHtml(snap)}</p><p>${escapeHtml(live)}</p>`;
  const badge = $("mom-sess-badge");
  if (badge) {
    const lab = sessionLabel(clock);
    badge.hidden = !lab;
    badge.textContent = lab ? `報價時段：${lab}` : "";
    badge.dataset.sess = lab ? clock : "";
  }
}


function isSortableNumber(v) {
  return v != null && v !== "" && Number.isFinite(Number(v));
}

function sortField(row) {
  if (state.sortKey === "r3m") return row.r3m;
  if (state.sortKey === "r6m") return row.r6m;
  if (state.sortKey === "chg") return row.liveChange;
  return null;
}

function sortedVisibleRows() {
  const list = visibleRows().slice();
  const key = state.sortKey;
  if (!key) return list;
  const dir = state.sortDir === "asc" ? 1 : -1;
  list.sort((a, b) => {
    const av = sortField(a);
    const bv = sortField(b);
    const aOk = isSortableNumber(av);
    const bOk = isSortableNumber(bv);
    if (!aOk && !bOk) return a.ticker.localeCompare(b.ticker);
    if (!aOk) return 1;
    if (!bOk) return -1;
    const d = Number(av) - Number(bv);
    if (d === 0) return a.ticker.localeCompare(b.ticker);
    return d * dir;
  });
  return list;
}

function sortLabel(key) {
  return { r3m: "3個月", r6m: "6個月", chg: "當日" }[key] || "";
}

function paintSortHeaders() {
  document.querySelectorAll("#mom-table thead .mom-sort").forEach((btn) => {
    const key = btn.getAttribute("data-sort");
    const th = btn.closest("th");
    const cue = btn.querySelector(".cue");
    const on = state.sortKey === key;
    btn.classList.toggle("on", on);
    if (th) th.setAttribute("aria-sort", on ? (state.sortDir === "asc" ? "ascending" : "descending") : "none");
    if (on) {
      const isAsc = state.sortDir === "asc";
      if (cue) cue.textContent = isAsc ? "↑ 正序" : "↓ 逆序";
      btn.setAttribute("aria-label", `按 ${sortLabel(key)} 排序，現為${isAsc ? "正序" : "逆序"}，再按一次改為${isAsc ? "逆序" : "正序"}`);
    } else {
      if (cue) cue.textContent = "↕";
      btn.setAttribute("aria-label", `按 ${sortLabel(key)} 排序`);
    }
  });
}

function renderTable() {
  const list = sortedVisibleRows();
  paintSortHeaders();
  const sortHint = state.sortKey
    ? `，按${sortLabel(state.sortKey)} ${state.sortDir === "asc" ? "正序" : "逆序"}排列；無數字的列固定排在最後`
    : "";
  $("mom-count").textContent = `顯示 ${list.length}／${state.universe.length} 隻${sortHint}`;
  const body = $("mom-body");
  if (!list.length) {
    body.innerHTML = `<tr><td colspan="9">沒有符合篩選的成分股。</td></tr>`;
    return;
  }
  body.innerHTML = list.map((r) => {
    const label = r.state ? (STATE_LABEL[r.state] || r.state) : "未能核實";
    const stClass = r.state || "none";
    const price = r.livePrice != null ? r.livePrice : r.price;
    const chg = r.liveChange;
    const notes = r.notes.length
      ? r.notes.map((n) => `<span class="note-flag">${escapeHtml(n)}</span>`).join("")
      : "—";
    return `<tr data-ticker="${escapeHtml(r.ticker)}">
      <th scope="row">${escapeHtml(r.ticker)}</th>
      <td class="name" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</td>
      <td class="pills">${indexPills(r)}</td>
      <td><span class="mom-tag ${escapeHtml(stClass)}">${escapeHtml(label)}</span></td>
      <td class="num ${cls(r.r3m)}">${pct(r.r3m)}</td>
      <td class="num ${cls(r.r6m)}">${pct(r.r6m)}</td>
      <td class="num px">${escapeHtml(px(price))}</td>
      <td class="num chg ${cls(chg)}">${chg == null ? "—" : pct(chg)}</td>
      <td class="notes">${notes}</td>
    </tr>`;
  }).join("");
}

function render() {
  renderStamp();
  renderKpis();
  renderTable();
}

function paintChips() {
  const states = [
    ["all", "全部"],
    ["strong", "強動能"],
    ["medium", "中等動能"],
    ["flat", "弱動能／橫行"],
    ["weak", "轉弱／回調"],
    ["unverified", "未能核實"],
  ];
  const indexes = [
    ["all", "全部指數"],
    ["sp500", "標普500"],
    ["ndx", "納指100"],
    ["dji", "道瓊斯"],
  ];
  $("mom-states").innerHTML = states.map(([id, label]) =>
    `<button type="button" class="chip${state.filterState === id ? " on" : ""}" data-state="${id}">${label}</button>`
  ).join("");
  $("mom-indexes").innerHTML = indexes.map(([id, label]) =>
    `<button type="button" class="chip${state.filterIndex === id ? " on" : ""}" data-index="${id}">${label}</button>`
  ).join("");
}

async function loadScreen() {
  const uniRes = await fetch(UNIVERSE_URL, { cache: "no-store" });
  if (!uniRes.ok) throw new Error(`成分名單載入失敗（${uniRes.status}）`);
  const uni = await uniRes.json();
  const items = Array.isArray(uni.items) ? uni.items : [];
  if (items.length !== 518) {
    console.warn("universe count", items.length);
  }
  state.universe = items;

  const res = await fetch(SCREEN_API, { cache: "no-store" });
  if (!res.ok) throw new Error(`收市快照載入失敗（${res.status}）`);
  const payload = await res.json();
  merge(items, payload);
  paintChips();
  render();
}

function applyQuotes(quotes, clock) {
  const q = quotes || {};
  state.rows.forEach((r) => {
    const o = q[r.ticker];
    if (!o) return;
    if (clock === "regular") {
      if (o.p == null) return;
      r.livePrice = Number(o.p);
      r.liveChange = o.c != null ? Number(o.c) : null;
      r.liveSession = "regular";
      r.liveAt = o.t != null ? new Date(Number(o.t) * 1000) : null;
      return;
    }
    if (clock === "pre") {
      if (o.preP == null || o.preT == null || !isPreQuoteTime(etPartsFromUnix(o.preT))) return;
      r.livePrice = Number(o.preP);
      r.liveChange = o.preC != null ? Number(o.preC) : null;
      r.liveSession = "pre";
      r.liveAt = new Date(Number(o.preT) * 1000);
      return;
    }
    if (clock === "post") {
      if (o.postP == null || o.postT == null || !isPostQuoteTime(etPartsFromUnix(o.postT))) return;
      r.livePrice = Number(o.postP);
      r.liveChange = o.postC != null ? Number(o.postC) : null;
      r.liveSession = "post";
      r.liveAt = new Date(Number(o.postT) * 1000);
    }
  });
  state.quotesAt = new Date();
  state.quoteSession = clock;
}

async function fetchQuotes() {
  const clock = usSessionClock();
  if (!isUsQuoteWindow()) {
    state.rows.forEach(clearLive);
    state.quotesAt = null;
    state.quoteSession = clock;
    render();
    return;
  }
  state.rows.forEach((r) => {
    if (r.liveSession && r.liveSession !== clock) clearLive(r);
  });
  const tickers = state.rows.map((r) => r.ticker);
  for (let i = 0; i < tickers.length; i += CHUNK) {
    if (usSessionClock() !== clock) break;
    const chunk = tickers.slice(i, i + CHUNK);
    try {
      const url = `${QUOTES_API}?symbols=${encodeURIComponent(chunk.join(","))}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) continue;
      const data = await res.json();
      applyQuotes(data.quotes || {}, clock);
      renderStamp();
      renderTable();
    } catch (_) { /* keep snapshot fields; do not invent live prices */ }
  }
}

function startQuotes() {
  if (state.quoteTimer) {
    clearInterval(state.quoteTimer);
    state.quoteTimer = null;
  }
  if (!isUsQuoteWindow()) {
    state.rows.forEach(clearLive);
    state.quotesAt = null;
    state.quoteSession = usSessionClock();
    renderStamp();
    return;
  }
  fetchQuotes();
  state.quoteTimer = setInterval(() => {
    if (!isUsQuoteWindow()) {
      clearInterval(state.quoteTimer);
      state.quoteTimer = null;
      state.rows.forEach(clearLive);
      state.quotesAt = null;
      state.quoteSession = usSessionClock();
      render();
      return;
    }
    fetchQuotes();
  }, QUOTE_MS);
}


function bindSort() {
  const table = $("mom-table");
  if (!table) return;
  table.querySelector("thead").addEventListener("click", (e) => {
    const btn = e.target.closest(".mom-sort[data-sort]");
    if (!btn) return;
    const key = btn.getAttribute("data-sort");
    if (state.sortKey === key) {
      state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
    } else {
      state.sortKey = key;
      state.sortDir = "desc";
    }
    renderTable();
  });
}

function bindFilters() {
  $("mom-states").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-state]");
    if (!btn) return;
    state.filterState = btn.getAttribute("data-state");
    paintChips();
    renderTable();
  });
  $("mom-indexes").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-index]");
    if (!btn) return;
    state.filterIndex = btn.getAttribute("data-index");
    paintChips();
    renderTable();
  });
  $("mom-q").addEventListener("input", () => {
    state.query = $("mom-q").value || "";
    renderTable();
  });
}

function readCheck() {
  const o = {};
  KEYS.forEach((k) => {
    const el = document.querySelector(`input[name="${k}"]:checked`);
    o[k] = el ? el.value : "unknown";
  });
  return o;
}

function writeCheck(s) {
  KEYS.forEach((k) => {
    const v = s[k] || "unknown";
    const el = document.querySelector(`input[name="${k}"][value="${v}"]`);
    if (el) el.checked = true;
  });
}

function loadCheck() {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s && typeof s === "object") writeCheck(s);
  } catch (_) { /* ignore */ }
}

function saveCheck() {
  try { localStorage.setItem(STORAGE, JSON.stringify(readCheck())); } catch (_) { /* ignore */ }
}

function renderCheck() {
  const s = readCheck();
  saveCheck();
  const vals = TREND.map((k) => s[k]);
  const yes = vals.filter((v) => v === "yes").length;
  const no = vals.filter((v) => v === "no").length;
  const unk = vals.filter((v) => v === "unknown").length;
  const box = $("mom-result");
  if (!box) return;
  let title, body, tone;
  if (unk === TREND.length && no === 0 && yes === 0) {
    tone = "unknown";
    title = "尚未開始檢查";
    body = "請就已核實的趨勢條件，按你自己看到的圖作答。系統不會代判。";
  } else if (no > 0 && unk === 0 && yes + no === TREND.length) {
    tone = "consider";
    title = "尚未全部符合";
    body = "已核實的趨勢條件裡，有項目你標為尚未符合。這不是賣出評級，只是把你自己的觀察整理出來。";
  } else if (yes === TREND.length) {
    tone = "observe";
    title = "趨勢條件已勾選為符合";
    body = "五項已核實的趨勢條件，你都標為符合。這需要你自己睇圖，不是買入、持有或策略配對評級。";
  } else {
    tone = "consider";
    title = "尚有項目未判斷或未符合";
    body = `已符合 ${yes} 項、尚未符合 ${no} 項、未判斷 ${unk} 項（共 ${TREND.length} 項已核實條件）。請補完你自己的觀察。`;
  }
  const liq = s.liq_active;
  let liqNote = "";
  if (liq === "yes") liqNote = "成交是否活躍：你標為是。講義只寫原則，本頁沒有量化門檻。";
  else if (liq === "no") liqNote = "成交是否活躍：你標為否。講義提醒要有足夠成交，這不是自動禁交易。";
  box.className = "result";
  box.dataset.tone = tone;
  box.innerHTML = `<strong>${title}</strong><p>${body}</p>${liqNote ? `<p class="fine">${liqNote}</p>` : ""}`;
}

function bindCheck() {
  if (!$("mom-form")) return;
  loadCheck();
  document.querySelectorAll("#mom-form input").forEach((el) => {
    el.addEventListener("change", renderCheck);
  });
  $("mom-reset").addEventListener("click", () => {
    writeCheck(Object.fromEntries(KEYS.map((k) => [k, "unknown"])));
    try { localStorage.removeItem(STORAGE); } catch (_) { /* ignore */ }
    renderCheck();
  });
  renderCheck();
}

async function init() {
  paintChips();
  bindFilters();
  bindSort();
  bindCheck();
  try {
    await loadScreen();
    startQuotes();
  } catch (err) {
    $("mom-stamp").textContent = `未能載入：${err && err.message ? err.message : "未知錯誤"}`;
    $("mom-body").innerHTML = `<tr><td colspan="9">收市快照或成分名單未能載入。</td></tr>`;
  }
}

init();
