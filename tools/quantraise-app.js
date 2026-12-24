// 波幅機率表 (Expected Price) Frontend Application

const DEFAULT_PERCENTS = Array.from({ length: 20 }, (_, i) => 100 - i * 5);

const state = {
  presetSymbols: [],
  popularSymbols: [],
  catalog: [],
  watchlist: [],
  activeGroup: "all",
  remoteResults: [],
  remoteQuery: "",
  symbol: "",
  startDate: "",
  endDate: "",
  percents: [...DEFAULT_PERCENTS],
  selectedPercent: 80,
  mode: "auto",
  lastResponse: null,
  chartInstance: null,
  historyState: {
    direction: "up",
    card: null,
    rows: [],
    sortKey: "start_real",
    sortDir: "desc",
    elapsedMs: 0,
  },
};

const $ = (id) => document.getElementById(id);

// Elements
const symbolInput = $("symbol-input");
const symbolCaret = $("symbol-caret");
const symbolMenu = $("symbol-menu");
const comboTabs = $("combo-tabs");
const comboList = $("combo-list");
const catalogCount = $("catalog-count");
const startDateInput = $("start-date-input");
const endDateInput = $("end-date-input");
const daysHint = $("days-hint");
const percentBtn = $("percent-btn");
const percentBtnText = $("percent-btn-text");
const percentMenu = $("percent-menu");
const submitBtn = $("submit-btn");
const submitLabel = $("submit-label");
const queryForm = $("query-form");
const modeSwitch = $("mode-switch");

const emptyState = $("empty-state");
const loadingState = $("loading-state");
const resultsContent = $("results-content");
const cardsGrid = $("cards-grid");
const resSymbolBadge = $("res-symbol-badge");
const resExchangeBadge = $("res-exchange-badge");
const resWindowText = $("res-window-text");
const resApiMs = $("res-api-ms");
const recomputeBtn = $("recompute-btn");
const metaPill = $("meta-pill");
const toastEl = $("toast");

const themeToggle = $("theme-toggle");
const themeThumb = $("theme-thumb");

// ---------------------------------------------------------------------------
// Toast & Theme
// ---------------------------------------------------------------------------

let toastTimer = null;
function showToast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.className = `toast${isError ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 4200);
}

function initTheme() {
  const saved = localStorage.getItem("expected_price_theme") || "light";
  applyTheme(saved);
  themeToggle.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    localStorage.setItem("expected_price_theme", next);
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const isDark = theme === "dark";
  themeToggle.setAttribute("aria-checked", String(isDark));
  themeThumb.textContent = isDark ? "☾" : "☀";
}

// ---------------------------------------------------------------------------
// Date & Validation Helpers
// ---------------------------------------------------------------------------

function isIsoDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || "")) return false;
  const d = new Date(`${str}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

function diffDays(startStr, endStr) {
  if (!isIsoDate(startStr) || !isIsoDate(endStr)) return null;
  const s = new Date(`${startStr}T00:00:00Z`);
  const e = new Date(`${endStr}T00:00:00Z`);
  return Math.round((e - s) / 86400000);
}

function addCalendarDays(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function formatZhDate(iso) {
  if (!iso) return "-";
  const [y, m, d] = iso.split("-");
  return `${y}年${m}月${d}日`;
}

function formatNum(val, decimals = 4) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return Number(val).toFixed(decimals);
}

function formatPct(val, decimals = 2) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "-";
  return `${Number(val).toFixed(decimals)}%`;
}

function getDateValidation() {
  const s = startDateInput.value;
  const e = endDateInput.value;
  const days = diffDays(s, e);
  if (days === null) {
    daysHint.textContent = "最多 180 天";
    daysHint.classList.remove("invalid");
    return { valid: false, days: null };
  }
  if (days < 1) {
    daysHint.textContent = `End Date 須晚於 Start Date（現 ${days} 天）`;
    daysHint.classList.add("invalid");
    return { valid: false, days };
  }
  if (days > 180) {
    daysHint.textContent = `最多 180 天（現 ${days} 天）`;
    daysHint.classList.add("invalid");
    return { valid: false, days };
  }
  daysHint.textContent = `最多 180 天（現 ${days} 天）`;
  daysHint.classList.remove("invalid");
  return { valid: true, days };
}

function resetPercentAndResults(clearResults = false) {
  state.percents = [...DEFAULT_PERCENTS];
  if (state.selectedPercent === null) {
    state.selectedPercent = 80;
  }
  percentBtnText.textContent = `${state.selectedPercent}%`;
  percentBtn.classList.remove("placeholder");
  percentMenu.classList.add("hidden");
  updateSubmitState();
  if (clearResults) {
    state.lastResponse = null;
    resultsContent.classList.add("hidden");
    loadingState.classList.add("hidden");
    emptyState.classList.remove("hidden");
    metaPill.classList.add("hidden");
    metaPill.textContent = "";
  }
}

function updateSubmitState() {
  const { valid } = getDateValidation();
  const hasSymbol = symbolInput.value.trim().length > 0;
  const hasPct = state.selectedPercent !== null;
  submitBtn.disabled = !(valid && hasSymbol && hasPct);
}

// ---------------------------------------------------------------------------
// Symbol Combobox (Curated 100+ HK/US/Index Catalog + Watchlist + Live Yahoo Search)
// ---------------------------------------------------------------------------

function loadWatchlist() {
  try {
    const saved = JSON.parse(localStorage.getItem("expected_price_watchlist") || "[]");
    if (Array.isArray(saved)) state.watchlist = saved;
  } catch {
    state.watchlist = [];
  }
}

function saveWatchlist() {
  try {
    localStorage.setItem("expected_price_watchlist", JSON.stringify(state.watchlist));
  } catch {}
}

function toggleWatchlist(sym) {
  const idx = state.watchlist.indexOf(sym);
  if (idx >= 0) {
    state.watchlist.splice(idx, 1);
  } else {
    state.watchlist.unshift(sym);
  }
  saveWatchlist();
  renderSymbolMenu(symbolInput.value);
}

function engine() {
  if (!window.ExpectedPriceEngine) throw new Error("計算引擎尚未載入");
  return window.ExpectedPriceEngine;
}

function showQueryError(message) {
  state.lastResponse = null;
  loadingState.classList.add("hidden");
  resultsContent.classList.add("hidden");
  emptyState.classList.remove("hidden");
  const title = emptyState.querySelector("h3");
  const desc = emptyState.querySelector("p");
  if (title) title.textContent = "無法顯示結果";
  if (desc) desc.textContent = message || "未能載入該股票的日線數據。";
  metaPill.classList.add("hidden");
  metaPill.textContent = "";
  showToast(message, true);
}

function resetEmptyStateCopy() {
  const title = emptyState.querySelector("h3");
  const desc = emptyState.querySelector("p");
  if (title) title.textContent = "尚未查詢";
  if (desc) {
    desc.innerHTML = "請先選擇或輸入 Symbol、Start Date 及 End Date，再點擊 <strong>Percent</strong> 載入 20 年波幅機率桶並按 <strong>Submit</strong>。";
  }
}

async function loadSymbols() {
  loadWatchlist();
  const data = engine().symbolsPayload();
  state.presetSymbols = data.symbols || [];
  state.popularSymbols = data.popular || [];
  state.catalog = data.catalog || [];
  if (catalogCount && state.catalog.length) {
    catalogCount.textContent = `內置 ${state.catalog.length} 隻港股／美股／指數`;
  }
  renderSymbolMenu("");
}

function renderCatalogRow(item, currentVal) {
  const isStar = state.watchlist.includes(item.symbol);
  const isActive = item.symbol.toUpperCase() === currentVal;
  return `
    <div class="combo-row">
      <button type="button" class="combo-star${isStar ? " starred" : ""}" data-star-sym="${item.symbol}" title="${isStar ? "移出自選" : "加入自選"}">${isStar ? "★" : "☆"}</button>
      <button type="button" class="combo-item${isActive ? " active" : ""}" data-sym="${item.symbol}">
        <span class="combo-item-main">
          <span class="combo-sym">${item.symbol}</span>
          <span class="combo-name">${item.name || ""}</span>
        </span>
        <span class="combo-mkt">${item.market || ""}</span>
      </button>
    </div>`;
}

function renderSymbolMenu(filterText) {
  const qRaw = filterText.trim();
  const q = qRaw.toUpperCase();
  const curVal = q;
  const grp = state.activeGroup;

  // Allow matching numeric HK code without leading zeros (e.g. "700" -> "0700.HK")
  const paddedHk = /^\d{1,5}$/.test(q) ? `${String(Number(q)).padStart(4, "0")}.HK` : null;

  const matches = (item) => {
    if (!q) return true;
    const sym = item.symbol.toUpperCase();
    const nm = (item.name || "").toUpperCase();
    return sym.includes(q) || nm.includes(q) || (paddedHk && sym.includes(paddedHk));
  };

  let items = state.catalog;
  if (grp === "watchlist") {
    const map = new Map(state.catalog.map((x) => [x.symbol, x]));
    items = state.watchlist.map((sym) => map.get(sym) || { symbol: sym, name: "自訂自選", market: "WATCH", group: "custom" });
  } else if (grp !== "all") {
    items = state.catalog.filter((x) => x.group === grp);
  }

  const filtered = items.filter(matches);
  let html = "";

  if (grp === "all" && !q) {
    if (state.watchlist.length) {
      const map = new Map(state.catalog.map((x) => [x.symbol, x]));
      const wItems = state.watchlist.map((sym) => map.get(sym) || { symbol: sym, name: "自訂自選", market: "WATCH" });
      html += `<div class="combo-group-label">★ 我的自選 (${wItems.length})</div>`;
      html += wItems.map((it) => renderCatalogRow(it, curVal)).join("");
    }
    const groups = [
      { id: "hk", label: "港股 HKEX" },
      { id: "us", label: "美股 US" },
      { id: "index", label: "指數 / ETF / 商品 / 加密貨幣" },
    ];
    groups.forEach((g) => {
      const list = filtered.filter((x) => x.group === g.id);
      if (list.length) {
        html += `<div class="combo-group-label">${g.label} (${list.length})</div>`;
        html += list.map((it) => renderCatalogRow(it, curVal)).join("");
      }
    });
  } else {
    if (filtered.length) {
      const groupTitle = grp === "watchlist" ? "★ 我的自選" : q ? `內置清單符合 (${filtered.length})` : `股票清單 (${filtered.length})`;
      html += `<div class="combo-group-label">${groupTitle}</div>`;
      html += filtered.map((it) => renderCatalogRow(it, curVal)).join("");
    } else if (grp === "watchlist" && !q) {
      html += `<div class="combo-empty">尚未加入自選股，點選任一股票左側 ☆ 即可收藏。</div>`;
    }
  }

  // Remote Yahoo Finance search results
  if (q && state.remoteQuery === q && state.remoteResults.length) {
    const existing = new Set(filtered.map((x) => x.symbol.toUpperCase()));
    const extraRemote = state.remoteResults.filter((x) => !existing.has(x.symbol.toUpperCase()));
    if (extraRemote.length) {
      html += `<div class="combo-group-label">Yahoo Finance 全球搜尋結果 (${extraRemote.length})</div>`;
      html += extraRemote.map((it) => renderCatalogRow(it, curVal)).join("");
    }
  }

  // Always allow direct custom ticker entry
  const directSym = paddedHk || q;
  if (q && !filtered.some((x) => x.symbol.toUpperCase() === directSym)) {
    html += `<div class="combo-group-label">直接查詢任意代號</div>`;
    html += `<button type="button" class="combo-item" data-sym="${directSym}"><span class="combo-item-main"><span class="combo-sym">直接使用「${directSym}」</span><span class="combo-name">支援全球 Yahoo Finance 代號</span></span><span class="combo-mkt">Custom</span></button>`;
  }

  comboList.innerHTML = html || `<div class="combo-empty">請輸入任意港股／美股代號（例如 0700.HK、NVDA、^HSI）</div>`;
}

let remoteSearchTimer = null;
function scheduleRemoteSearch(qRaw) {
  clearTimeout(remoteSearchTimer);
  const q = qRaw.trim().toUpperCase();
  if (q.length < 2) {
    state.remoteQuery = "";
    state.remoteResults = [];
    return;
  }
  remoteSearchTimer = setTimeout(() => {
    try {
      const data = engine().searchCatalog(qRaw.trim());
      if (symbolInput.value.trim().toUpperCase() !== q) return;
      state.remoteQuery = q;
      state.remoteResults = data.results || [];
      if (!symbolMenu.classList.contains("hidden")) {
        renderSymbolMenu(symbolInput.value);
      }
    } catch {}
  }, 120);
}

function openSymbolMenu() {
  percentMenu.classList.add("hidden");
  closeCalendar();
  renderSymbolMenu(symbolInput.value);
  symbolMenu.classList.remove("hidden");
}

function closeSymbolMenu() {
  symbolMenu.classList.add("hidden");
}

symbolInput.addEventListener("focus", openSymbolMenu);
symbolInput.addEventListener("input", () => {
  openSymbolMenu();
  scheduleRemoteSearch(symbolInput.value);
  resetPercentAndResults(true);
  resetEmptyStateCopy();
});
symbolCaret.addEventListener("click", (e) => {
  e.stopPropagation();
  if (symbolMenu.classList.contains("hidden")) {
    openSymbolMenu();
    symbolInput.focus();
  } else {
    closeSymbolMenu();
  }
});

comboTabs.addEventListener("click", (e) => {
  e.stopPropagation();
  const tab = e.target.closest(".combo-tab");
  if (!tab) return;
  state.activeGroup = tab.dataset.group;
  comboTabs.querySelectorAll(".combo-tab").forEach((t) => t.classList.toggle("active", t === tab));
  renderSymbolMenu(symbolInput.value);
});

symbolMenu.addEventListener("click", (e) => {
  e.stopPropagation();
  const starBtn = e.target.closest(".combo-star[data-star-sym]");
  if (starBtn) {
    toggleWatchlist(starBtn.dataset.starSym);
    return;
  }
  const btn = e.target.closest(".combo-item");
  if (!btn) return;
  symbolInput.value = btn.dataset.sym;
  closeSymbolMenu();
  resetPercentAndResults(true);
  resetEmptyStateCopy();
  updateSubmitState();
});

// ---------------------------------------------------------------------------
// Percent Dropdown (Always Ready: 100%..5%, Never Hijacks Focus to Symbol)
// ---------------------------------------------------------------------------

function renderPercentMenu() {
  const list = state.percents.length ? state.percents : DEFAULT_PERCENTS;
  percentMenu.innerHTML = list
    .map(
      (p) =>
        `<button type="button" class="percent-item${p === state.selectedPercent ? " active" : ""}" data-pct="${p}">
          <span>${p}%</span>
          <span class="meta-text">${p === 100 ? "全部年份達成（最保守）" : p === list[list.length - 1] ? "歷史極值" : ""}</span>
        </button>`
    )
    .join("");
}

percentBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  closeSymbolMenu();
  closeCalendar();
  if (!percentMenu.classList.contains("hidden")) {
    percentMenu.classList.add("hidden");
    return;
  }
  renderPercentMenu();
  percentMenu.classList.remove("hidden");
});

percentMenu.addEventListener("click", (e) => {
  e.stopPropagation();
  const btn = e.target.closest(".percent-item");
  if (!btn) return;
  state.selectedPercent = Number(btn.dataset.pct);
  percentBtnText.textContent = `${state.selectedPercent}%`;
  percentBtn.classList.remove("placeholder");
  percentMenu.classList.add("hidden");
  updateSubmitState();
  if (state.lastResponse && getDateValidation().valid && symbolInput.value.trim()) {
    runQuery(false);
  }
});

// Close dropdowns on outside click
document.addEventListener("click", (e) => {
  if (!e.target.closest("#symbol-combobox")) closeSymbolMenu();
  if (!e.target.closest(".percent-wrap")) percentMenu.classList.add("hidden");
  if (!e.target.closest("#calendar-popover") && !e.target.closest(".date-input-wrap")) {
    closeCalendar();
  }
});

// ---------------------------------------------------------------------------
// Interactive Date Picker Calendar Popover
// ---------------------------------------------------------------------------

const calPopover = $("calendar-popover");
const calYearSelect = $("cal-year-select");
const calMonthSelect = $("cal-month-select");
const calPrevBtn = $("cal-prev-btn");
const calNextBtn = $("cal-next-btn");
const calDaysGrid = $("cal-days");
const calModeBanner = $("cal-mode-banner");
const calTodayBtn = $("cal-today-btn");
const startCalBtn = $("start-cal-btn");
const endCalBtn = $("end-cal-btn");

const calState = {
  open: false,
  target: "start", // "start" | "end" | "scr-start" | "scr-end"
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(), // 0..11
};

function getCalPair(target) {
  if (target === "scr-start" || target === "scr-end") {
    return {
      isStart: target === "scr-start",
      startEl: $("scr-start-input"),
      endEl: $("scr-end-input"),
      startTarget: "scr-start",
      endTarget: "scr-end",
      onUpdate: () => validateScreenerDates(),
    };
  }
  return {
    isStart: target === "start",
    startEl: startDateInput,
    endEl: endDateInput,
    startTarget: "start",
    endTarget: "end",
    onUpdate: () => {
      const { valid } = getDateValidation();
      resetPercentAndResults(true);
      resetEmptyStateCopy();
    },
  };
}

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function initCalendarControls() {
  const curYear = new Date().getFullYear();
  let yHtml = "";
  for (let y = curYear + 2; y >= 2005; y -= 1) {
    yHtml += `<option value="${y}">${y}年</option>`;
  }
  calYearSelect.innerHTML = yHtml;

  let mHtml = "";
  for (let m = 0; m < 12; m += 1) {
    mHtml += `<option value="${m}">${m + 1}月</option>`;
  }
  calMonthSelect.innerHTML = mHtml;

  calYearSelect.addEventListener("change", () => {
    calState.viewYear = Number(calYearSelect.value);
    renderCalendar();
  });

  calMonthSelect.addEventListener("change", () => {
    calState.viewMonth = Number(calMonthSelect.value);
    renderCalendar();
  });

  calPrevBtn.addEventListener("click", () => {
    calState.viewMonth -= 1;
    if (calState.viewMonth < 0) {
      calState.viewMonth = 11;
      calState.viewYear -= 1;
    }
    renderCalendar();
  });

  calNextBtn.addEventListener("click", () => {
    calState.viewMonth += 1;
    if (calState.viewMonth > 11) {
      calState.viewMonth = 0;
      calState.viewYear += 1;
    }
    renderCalendar();
  });

  calTodayBtn.addEventListener("click", () => {
    const t = todayIso();
    const [y, m] = t.split("-").map(Number);
    calState.viewYear = y;
    calState.viewMonth = m - 1;
    selectCalendarDate(t);
  });

  calPopover.querySelectorAll("[data-cal-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = todayIso();
      let s = t;
      let e = t;
      switch (btn.dataset.calPreset) {
        case "past30":
          s = addCalendarDays(t, -30);
          e = t;
          break;
        case "past60":
          s = addCalendarDays(t, -60);
          e = t;
          break;
        case "next30":
          s = t;
          e = addCalendarDays(t, 30);
          break;
        case "next60":
          s = t;
          e = addCalendarDays(t, 60);
          break;
      }
      const pair = getCalPair(calState.target);
      pair.startEl.value = s;
      pair.endEl.value = e;
      pair.onUpdate();
      closeCalendar();
    });
  });

  calDaysGrid.addEventListener("click", (e) => {
    e.stopPropagation();
    const btn = e.target.closest(".cal-day[data-iso]");
    if (!btn || btn.disabled) return;
    selectCalendarDate(btn.dataset.iso);
  });

  calPopover.addEventListener("click", (e) => {
    e.stopPropagation();
  });
}

function positionCalendar(anchorEl) {
  const rect = anchorEl.getBoundingClientRect();
  const popW = 312;
  const popH = 385;
  let left = rect.left;
  if (left + popW > window.innerWidth - 12) {
    left = Math.max(12, window.innerWidth - popW - 12);
  }
  let top = rect.bottom + 8;
  if (top + popH > window.innerHeight - 12 && rect.top - popH - 8 > 12) {
    top = rect.top - popH - 8;
  }
  calPopover.style.left = `${left}px`;
  calPopover.style.top = `${top}px`;
}

function openCalendar(target) {
  closeSymbolMenu();
  percentMenu.classList.add("hidden");
  calState.open = true;
  calState.target = target;

  document.querySelectorAll(".date-input-wrap").forEach((w) => {
    w.classList.toggle("active", w.dataset.dateWrap === target);
  });

  const pair = getCalPair(target);
  const activeVal = pair.isStart ? pair.startEl.value : pair.endEl.value;
  const fallbackVal = pair.isStart ? pair.endEl.value : pair.startEl.value;
  const refIso = isIsoDate(activeVal) ? activeVal : isIsoDate(fallbackVal) ? fallbackVal : todayIso();
  const [y, m] = refIso.split("-").map(Number);
  calState.viewYear = y;
  calState.viewMonth = m - 1;

  const anchor = document.querySelector(`.date-input-wrap[data-date-wrap="${target}"]`);
  calPopover.classList.remove("hidden");
  positionCalendar(anchor);
  renderCalendar();
}

function closeCalendar() {
  if (!calState.open) return;
  calState.open = false;
  calPopover.classList.add("hidden");
  document.querySelectorAll(".date-input-wrap").forEach((w) => w.classList.remove("active"));
}

function selectCalendarDate(iso) {
  const pair = getCalPair(calState.target);
  if (pair.isStart) {
    pair.startEl.value = iso;
    const curEnd = pair.endEl.value;
    const d = diffDays(iso, curEnd);
    if (d === null || d < 1 || d > 180) {
      pair.endEl.value = "";
    }
    pair.onUpdate();
    openCalendar(pair.endTarget);
  } else {
    pair.endEl.value = iso;
    pair.onUpdate();
    closeCalendar();
  }
}

function renderCalendar() {
  const { viewYear, viewMonth, target } = calState;
  calYearSelect.value = String(viewYear);
  calMonthSelect.value = String(viewMonth);

  const pair = getCalPair(target);
  const startVal = isIsoDate(pair.startEl.value) ? pair.startEl.value : null;
  const endVal = isIsoDate(pair.endEl.value) ? pair.endEl.value : null;
  const today = todayIso();

  const curDays = diffDays(startVal, endVal);
  calModeBanner.innerHTML = pair.isStart
    ? `<span>請選擇 <strong>Start Date</strong></span><span>${startVal || "未選"}</span>`
    : `<span>請選擇 <strong>End Date</strong>（最多 180 天）</span><span>${curDays ? `${curDays} 天` : startVal ? `${startVal} 起` : ""}</span>`;

  const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
  const startWeekday = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const gridStart = new Date(Date.UTC(viewYear, viewMonth, 1 - startWeekday));

  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const dt = new Date(gridStart.getTime() + i * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const inMonth = dt.getUTCMonth() === viewMonth;

    let disabled = false;
    if (!pair.isStart && startVal) {
      const span = diffDays(startVal, iso);
      if (span < 1 || span > 180) disabled = true;
    }

    const classes = ["cal-day"];
    if (!inMonth) classes.push("other-month");
    if (iso === today) classes.push("is-today");
    if (startVal && endVal && iso > startVal && iso < endVal) classes.push("in-range");
    if (iso === startVal || iso === endVal) classes.push("is-selected");

    cells.push(
      `<button type="button" class="${classes.join(" ")}" data-iso="${iso}"${disabled ? " disabled" : ""}>${dt.getUTCDate()}</button>`
    );
  }
  calDaysGrid.innerHTML = cells.join("");
}

startDateInput.addEventListener("click", () => openCalendar("start"));
endDateInput.addEventListener("click", () => openCalendar("end"));
startCalBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (calState.open && calState.target === "start") closeCalendar();
  else openCalendar("start");
});
endCalBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (calState.open && calState.target === "end") closeCalendar();
  else openCalendar("end");
});

window.addEventListener("resize", () => {
  if (calState.open) {
    const anchor = document.querySelector(`.date-input-wrap[data-date-wrap="${calState.target}"]`);
    if (anchor) positionCalendar(anchor);
  }
});

// Date inputs manual typing & validation
[startDateInput, endDateInput].forEach((el) => {
  el.addEventListener("input", () => {
    const { valid } = getDateValidation();
    resetPercentAndResults(true);
    resetEmptyStateCopy();
    if (calState.open && isIsoDate(el.value)) {
      const [y, m] = el.value.split("-").map(Number);
      calState.viewYear = y;
      calState.viewMonth = m - 1;
      renderCalendar();
    }
    if (!valid && el.value.length === 10) {
      resetPercentAndResults(true);
    }
  });
  el.addEventListener("change", () => {
    const { valid } = getDateValidation();
    resetPercentAndResults(true);
    resetEmptyStateCopy();
  });
});

// Mode switch
modeSwitch.addEventListener("click", (e) => {
  const btn = e.target.closest(".mode-btn");
  if (!btn) return;
  modeSwitch.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  state.mode = btn.dataset.mode;
  if (state.lastResponse && state.selectedPercent !== null) {
    runQuery(false);
  }
});

// Quick Sample Chips
document.querySelectorAll(".quick-chip").forEach((chip) => {
  chip.addEventListener("click", async () => {
    symbolInput.value = chip.dataset.sym;
    if (!startDateInput.value || !endDateInput.value) {
      const endIso = todayIso();
      const startIso = addCalendarDays(endIso, -53);
      startDateInput.value = startIso;
      endDateInput.value = endIso;
    }
    if (state.selectedPercent === null) {
      state.selectedPercent = 80;
      percentBtnText.textContent = "80%";
    }
    getDateValidation();
    updateSubmitState();
    runQuery(false);
  });
});

// ---------------------------------------------------------------------------
// Main Query & Result Cards Rendering
// ---------------------------------------------------------------------------

queryForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runQuery(false);
});

recomputeBtn.addEventListener("click", () => {
  runQuery(true);
});

async function runQuery(coldRecompute = false) {
  const { valid } = getDateValidation();
  if (!valid || !symbolInput.value.trim() || state.selectedPercent === null) return;

  emptyState.classList.add("hidden");
  resultsContent.classList.add("hidden");
  loadingState.classList.remove("hidden");
  submitBtn.disabled = true;
  submitLabel.textContent = "計算中…";
  state.lastResponse = null;

  const requestedSymbol = symbolInput.value.trim();
  const requestedStart = startDateInput.value;
  const requestedEnd = endDateInput.value;
  const requestedPercent = state.selectedPercent;
  const requestedMode = state.mode;

  try {
    const data = await engine().expectedPrice({
      symbol: requestedSymbol,
      start_date: requestedStart,
      end_date: requestedEnd,
      head: "1",
      percent: String(requestedPercent),
      mode: requestedMode,
      cold_recompute: coldRecompute ? "true" : "false",
    });

    if (
      symbolInput.value.trim() !== requestedSymbol ||
      startDateInput.value !== requestedStart ||
      endDateInput.value !== requestedEnd
    ) {
      return;
    }

    state.lastResponse = data;
    renderResults(data);
  } catch (err) {
    showQueryError(err.message || "查詢失敗");
  } finally {
    submitLabel.textContent = "Submit";
    updateSubmitState();
  }
}

function statusBadgeHtml(card) {
  switch (card.status) {
    case "instant_win":
      return `<span class="status-pill win">(已中-首日)</span>`;
    case "win":
      return `<span class="status-pill win">(已中 · ${card.first_hit_date})</span>`;
    case "in_progress":
      return `<span class="status-pill pending">(進行中)</span>`;
    case "pending":
      return `<span class="status-pill pending">(未開始)</span>`;
    default:
      return `<span class="status-pill lose">(唔中)</span>`;
  }
}

function renderDirectionCard(card, config) {
  const spLabels = { low: "最低價", high: "最高價", open: "開市價", close: "收市價" };
  const startPointLabel = spLabels[card.start_point] || "最低價";
  const volPct = formatPct(card.volatility * 100, 2);
  const actualText =
    card.actual_move_pct !== null && card.actual_move_pct !== undefined
      ? formatPct(card.actual_move_pct, 2)
      : "—";

  let targetsHtml = "";
  if (card.is_future) {
    const dirSymbol = card.direction === "up" ? `+${volPct}` : card.direction === "down" ? `-${volPct}` : `±${volPct}`;
    targetsHtml = `
      <div class="target-row is-pending">
        <div class="pending-target-wrap">
          <span class="target-label">預計歷史波幅 (${card.percent}%)</span>
          <span class="pending-target-note">待 ${formatZhDate(card.start_date)} 開始後顯示目標價</span>
        </div>
        <span class="target-price pending-vol">${dirSymbol}</span>
      </div>`;
  } else if (card.direction === "up") {
    targetsHtml = `
      <div class="target-row is-up">
        <span class="target-label">目標價 ↑ (+${volPct})</span>
        <span class="target-price">${formatNum(card.target.up, 4)}</span>
      </div>`;
  } else if (card.direction === "down") {
    targetsHtml = `
      <div class="target-row is-down">
        <span class="target-label">目標價 ↓ (-${volPct})</span>
        <span class="target-price">${formatNum(card.target.down, 4)}</span>
      </div>`;
  } else {
    targetsHtml = `
      <div class="target-row is-up">
        <span class="target-label">上望目標 ↑ (+${volPct})</span>
        <span class="target-price">${formatNum(card.target.up, 4)}</span>
      </div>
      <div class="target-row is-down">
        <span class="target-label">下望目標 ↓ (-${volPct})</span>
        <span class="target-price">${formatNum(card.target.down, 4)}</span>
      </div>`;
  }

  const anchorDisplay = card.is_future
    ? `${formatZhDate(card.start_date)} ${startPointLabel}（未開始）`
    : `${formatZhDate(card.start_date)} ${startPointLabel} (${formatNum(card.start_price, 2)})`;

  const volDetail = card.is_future
    ? `${volPct}`
    : `${volPct} (±${formatNum(card.pips, 4)})`;

  const rangeDetail = card.is_future
    ? `${card.start_date} → ${card.end_date}（${card.window_days} 天 · 尚未開始）`
    : `${card.start_date} → ${card.end_date}（實際 ${card.start_date_real} → ${card.end_date_real}）`;

  return `
    <article class="card result-card dir-${card.direction}">
      <div class="card-top">
        <div class="card-title-group">
          <span class="badge ${config.badgeClass}">${config.code}</span>
          <h3>${config.title}</h3>
        </div>
        ${statusBadgeHtml(card)}
      </div>

      <div class="card-window">${rangeDetail}</div>

      <div class="anchor-box">
        <div class="anchor-row">
          <span class="anchor-label">起點基準</span>
          <span class="anchor-val">${anchorDisplay}</span>
        </div>
        <div class="anchor-row">
          <span class="anchor-label">${card.percent}% 歷史波幅 (${card.total_years} 年樣本)</span>
          <span class="anchor-val">${volDetail}</span>
        </div>
      </div>

      <div class="target-block">${targetsHtml}</div>

      <div class="stats-row">
        <span class="meta-text">實際最大${config.moveLabel}：<strong>${actualText}</strong></span>
        ${
          !card.is_future
            ? `<span class="meta-text">區間高/低：${formatNum(card.high_price, 2)} / ${formatNum(card.low_price, 2)}</span>`
            : `<span class="meta-text">最新日線：${card.latest_bar_date}</span>`
        }
      </div>

      <div class="card-actions">
        <button type="button" class="btn btn-outline btn-sm" data-open-chart="${card.direction}">📈 K線圖</button>
        <button type="button" class="btn btn-outline btn-sm" data-open-history="${card.direction}">📋 過去數據</button>
      </div>
    </article>`;
}

function renderResults(data) {
  loadingState.classList.add("hidden");
  emptyState.classList.add("hidden");
  resultsContent.classList.remove("hidden");

  resSymbolBadge.textContent = `${data.symbol} · ${data.percent}%`;
  resExchangeBadge.textContent = data.exchange_badge || "";
  resWindowText.textContent = `查詢區間 ${data.start_date} → ${data.end_date}（${data.days} 天）· 最新 K 線 ${data.latest_bar_date}`;
  resApiMs.textContent = `API ${data.elapsed_ms} ms`;

  metaPill.textContent = `${data.symbol} · 最新日線 ${data.latest_bar_date}`;
  metaPill.classList.remove("hidden");

  const configs = {
    up:   { code: "UP",   title: "升波幅",   moveLabel: "升幅", badgeClass: "badge-up" },
    down: { code: "DOWN", title: "跌波幅",   moveLabel: "跌幅", badgeClass: "badge-down" },
    max:  { code: "MAX",  title: "最大波幅", moveLabel: "波幅", badgeClass: "badge-max" },
  };

  cardsGrid.innerHTML = ["up", "down", "max"]
    .map((dir) => renderDirectionCard(data[dir], configs[dir]))
    .join("");
}

cardsGrid.addEventListener("click", (e) => {
  const chartBtn = e.target.closest("[data-open-chart]");
  if (chartBtn && state.lastResponse) {
    openChartModal(chartBtn.dataset.openChart);
    return;
  }
  const histBtn = e.target.closest("[data-open-history]");
  if (histBtn && state.lastResponse) {
    openHistoryModal(histBtn.dataset.openHistory);
  }
});

// ---------------------------------------------------------------------------
// Modal Helpers
// ---------------------------------------------------------------------------

function openModal(id) {
  const el = $(id);
  el.classList.remove("hidden");
  el.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  const el = $(id);
  el.classList.add("hidden");
  el.setAttribute("aria-hidden", "true");
  if ($("chart-modal").classList.contains("hidden") && $("history-modal").classList.contains("hidden")) {
    document.body.style.overflow = "";
  }
}

document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
});

["chart-modal", "history-modal"].forEach((id) => {
  $(id).addEventListener("click", (e) => {
    if (e.target.id === id) closeModal(id);
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeCalendar();
    closeModal("chart-modal");
    closeModal("history-modal");
  }
});

// ---------------------------------------------------------------------------
// K-Line Candlestick Chart Modal (TradingView Lightweight Charts + SVG Fallback)
// ---------------------------------------------------------------------------

async function openChartModal(direction, customData = null) {
  const data = customData || state.lastResponse;
  if (!data || !data[direction]) return;
  const card = data[direction];
  const titles = { up: "升波幅", down: "跌波幅", max: "最大波幅" };
  const title = titles[direction];

  // Match QuantRaiser's 67-calendar-day lookback before Start Date
  const chartStart = addCalendarDays(data.start_date, -67);
  const chartEnd = data.end_date;

  $("chart-modal-title").textContent = `${title} · ${data.symbol}`;
  $("chart-modal-subtitle").textContent = card.start_date_real
    ? `實際視窗 ${card.start_date_real} → ${card.end_date_real}`
    : `目標視窗 ${card.start_date} → ${card.end_date}`;
  $("chart-badge-title").textContent = `${title} · ${data.symbol}`;
  $("chart-badge-exchange").textContent = data.exchange_badge || "";
  $("chart-badge-range").textContent = `${chartStart} → ${chartEnd}`;
  $("chart-window-pill").textContent = card.start_date_real
    ? `${card.start_date_real} → ${card.end_date_real}`
    : `${card.start_date} → ${card.end_date}`;

  // Target pills
  const pills = [];
  if (card.is_future) {
    const volPct = formatPct(card.volatility * 100, 2);
    pills.push(`<span class="badge badge-warn">未開始 · 待 ${card.start_date} 開市後計算目標價</span>`);
    pills.push(`<span class="badge badge-indigo">歷史波幅 ${volPct}</span>`);
  } else {
    pills.push(`<span class="badge badge-neutral">起點 ${formatNum(card.start_price, 2)}</span>`);
    if (card.target.up !== undefined) {
      pills.push(`<span class="badge badge-up">目標↑ ${formatNum(card.target.up, 2)}</span>`);
    }
    if (card.target.down !== undefined) {
      pills.push(`<span class="badge badge-down">目標↓ ${formatNum(card.target.down, 2)}</span>`);
    }
  }
  $("chart-target-pills").innerHTML = pills.join("");

  openModal("chart-modal");
  $("chart-loading").classList.remove("hidden");

  try {
    const hist = await engine().history(data.symbol, { start_date: chartStart, end_date: chartEnd });

    $("chart-footer-info").textContent = `資料來源：Yahoo Finance OHLC API · ${hist.count} 條K線`;
    renderCandlestickChart(hist.bars || [], card);
  } catch (err) {
    showToast(err.message, true);
  } finally {
    $("chart-loading").classList.add("hidden");
  }
}

function renderCandlestickChart(bars, card) {
  const container = $("tv-chart-container");
  if (state.chartInstance) {
    try {
      state.chartInstance.remove();
    } catch {}
    state.chartInstance = null;
  }
  container.innerHTML = "";

  if (!bars.length) {
    container.innerHTML = `<div style="display:grid;place-items:center;height:100%;color:var(--text-muted)">此區間沒有 K 線數據</div>`;
    return;
  }

  const isDark = document.documentElement.getAttribute("data-theme") === "dark";

  // Use TradingView Lightweight Charts if available
  if (window.LightweightCharts && typeof window.LightweightCharts.createChart === "function") {
    const chart = window.LightweightCharts.createChart(container, {
      width: container.clientWidth || 960,
      height: container.clientHeight || 440,
      layout: {
        background: { type: "solid", color: isDark ? "#0f172a" : "#ffffff" },
        textColor: isDark ? "#cbd5e1" : "#334155",
      },
      grid: {
        vertLines: { color: isDark ? "rgba(148,163,184,0.10)" : "rgba(148,163,184,0.18)" },
        horzLines: { color: isDark ? "rgba(148,163,184,0.10)" : "rgba(148,163,184,0.18)" },
      },
      crosshair: { mode: 0 },
      rightPriceScale: {
        borderColor: isDark ? "rgba(148,163,184,0.22)" : "rgba(148,163,184,0.3)",
      },
      timeScale: {
        borderColor: isDark ? "rgba(148,163,184,0.22)" : "rgba(148,163,184,0.3)",
        timeVisible: false,
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#16a34a",
      downColor: "#dc2626",
      borderUpColor: "#16a34a",
      borderDownColor: "#dc2626",
      wickUpColor: "#16a34a",
      wickDownColor: "#dc2626",
    });

    candleSeries.setData(
      bars.map((b) => ({
        time: b.date,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });
    volumeSeries.setData(
      bars.map((b) => ({
        time: b.date,
        value: b.volume,
        color: b.close >= b.open ? "rgba(22, 163, 74, 0.28)" : "rgba(220, 38, 38, 0.28)",
      }))
    );

    // Target dashed horizontal lines
    if (card.target.up !== undefined) {
      candleSeries.createPriceLine({
        price: card.target.up,
        color: "#16a34a",
        lineWidth: 2,
        lineStyle: 2, // Dashed
        axisLabelVisible: true,
        title: `目標↑ ${formatNum(card.target.up, 2)}`,
      });
    }
    if (card.target.down !== undefined) {
      candleSeries.createPriceLine({
        price: card.target.down,
        color: "#dc2626",
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `目標↓ ${formatNum(card.target.down, 2)}`,
      });
    }

    // Anchor start & first hit markers
    const markers = [];
    const barDates = new Set(bars.map((b) => b.date));
    if (card.start_date_real && barDates.has(card.start_date_real)) {
      markers.push({
        time: card.start_date_real,
        position: card.start_point === "high" ? "aboveBar" : "belowBar",
        color: "#5e72e4",
        shape: card.start_point === "high" ? "arrowDown" : "arrowUp",
        text: `起點 ${formatNum(card.start_price, 2)}`,
      });
    }
    if (card.first_hit_date && barDates.has(card.first_hit_date)) {
      markers.push({
        time: card.first_hit_date,
        position: card.hit_direction === "down" ? "belowBar" : "aboveBar",
        color: card.hit_direction === "down" ? "#dc2626" : "#16a34a",
        shape: "circle",
        text: card.bingo_1st ? "首日命中" : "命中目標",
      });
    }
    markers.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    if (markers.length) candleSeries.setMarkers(markers);

    chart.timeScale().fitContent();
    state.chartInstance = chart;

    const ro = new ResizeObserver(() => {
      if (state.chartInstance && container.clientWidth > 0) {
        state.chartInstance.applyOptions({ width: container.clientWidth, height: container.clientHeight });
      }
    });
    ro.observe(container);
    return;
  }

  // Offline SVG Candlestick Fallback
  renderSvgFallbackChart(container, bars, card, isDark);
}

function renderSvgFallbackChart(container, bars, card, isDark) {
  const w = container.clientWidth || 960;
  const h = container.clientHeight || 440;
  const pad = { top: 24, right: 86, bottom: 32, left: 16 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  let minP = Math.min(...bars.map((b) => b.low));
  let maxP = Math.max(...bars.map((b) => b.high));
  if (card.target.up !== undefined) maxP = Math.max(maxP, card.target.up);
  if (card.target.down !== undefined) minP = Math.min(minP, card.target.down);
  const span = Math.max(maxP - minP, 1e-6);
  minP -= span * 0.06;
  maxP += span * 0.06;

  const yOf = (p) => pad.top + ((maxP - p) / (maxP - minP)) * plotH;
  const stepX = plotW / Math.max(bars.length, 1);
  const bodyW = Math.max(2, Math.min(10, stepX * 0.64));

  const candles = bars
    .map((b, i) => {
      const cx = pad.left + (i + 0.5) * stepX;
      const color = b.close >= b.open ? "#16a34a" : "#dc2626";
      const yH = yOf(b.high);
      const yL = yOf(b.low);
      const yO = yOf(b.open);
      const yC = yOf(b.close);
      const top = Math.min(yO, yC);
      const bh = Math.max(1.5, Math.abs(yO - yC));
      return `<line x1="${cx}" y1="${yH}" x2="${cx}" y2="${yL}" stroke="${color}" stroke-width="1.2"/>
              <rect x="${cx - bodyW / 2}" y="${top}" width="${bodyW}" height="${bh}" fill="${color}" rx="1"/>`;
    })
    .join("");

  const lines = [];
  if (card.target.up !== undefined) {
    const y = yOf(card.target.up);
    lines.push(`<line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="#16a34a" stroke-width="1.8" stroke-dasharray="6 4"/>
      <text x="${w - pad.right + 6}" y="${y + 4}" fill="#16a34a" font-size="11" font-weight="700">↑ ${formatNum(card.target.up, 2)}</text>`);
  }
  if (card.target.down !== undefined) {
    const y = yOf(card.target.down);
    lines.push(`<line x1="${pad.left}" y1="${y}" x2="${w - pad.right}" y2="${y}" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="6 4"/>
      <text x="${w - pad.right + 6}" y="${y + 4}" fill="#dc2626" font-size="11" font-weight="700">↓ ${formatNum(card.target.down, 2)}</text>`);
  }

  container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" style="background:${isDark ? "#0f172a" : "#fff"}">${candles}${lines.join("")}</svg>`;
}

// ---------------------------------------------------------------------------
// 20-Year Historical Data Modal (過去數據)
// ---------------------------------------------------------------------------

function getHistoryColumns(direction) {
  const base = [
    { key: "start_date", label: "Start Date", num: false },
    { key: "end_date",   label: "End Date",   num: false },
    { key: "open",       label: "Open",       num: true, dec: 4 },
    { key: "high",       label: "High",       num: true, dec: 4 },
    { key: "low",        label: "Low",        num: true, dec: 4 },
    { key: "close",      label: "Close",      num: true, dec: 4 },
  ];
  if (direction === "up") {
    return [
      ...base,
      { key: "up_volatility", label: "Up Volatility", num: true, dec: 6 },
      { key: "start_real",    label: "Start Real",    num: false },
      { key: "high_end_real", label: "High End Real", num: false },
      { key: "up_percent",    label: "Up Percent",    num: true, pct: true },
    ];
  }
  if (direction === "down") {
    return [
      ...base,
      { key: "down_volatility", label: "Down Volatility", num: true, dec: 6 },
      { key: "start_real",      label: "Start Real",      num: false },
      { key: "low_end_real",    label: "Low End Real",    num: false },
      { key: "down_percent",    label: "Down Percent",    num: true, pct: true },
    ];
  }
  return [
    ...base,
    { key: "max_volatility", label: "Max Volatility", num: true, dec: 6 },
    { key: "start_real",     label: "Start Real",     num: false },
    { key: "max_end_real",   label: "Max End Real",   num: false },
    { key: "max_percent",    label: "Max Percent",    num: true, pct: true },
    { key: "max_direction",  label: "Max Direction",  num: false },
  ];
}

async function openHistoryModal(direction, cold = false, customData = null) {
  const data = customData || state.historyState.sourceData || state.lastResponse;
  if (!data || !data[direction]) return;
  const card = data[direction];

  state.historyState.sourceData = data;
  state.historyState.direction = direction;
  state.historyState.card = card;
  state.historyState.sortKey = "start_real";
  state.historyState.sortDir = "desc";

  $("history-modal-title").textContent = `${direction.toUpperCase()} · Years ${card.total_years}`;
  $("history-modal-subtitle").textContent = `Window ${card.start_date} ~ ${card.end_date} · Start Point ${card.start_point}`;
  openModal("history-modal");
  $("history-loading").classList.remove("hidden");

  try {
    const payload = await engine().years20({
      symbol: data.symbol,
      start_date: card.start_date,
      end_date: card.end_date,
      start_point: card.start_point,
      cold_recompute: cold ? "true" : "false",
    });

    state.historyState.rows = payload.rows || [];
    state.historyState.elapsedMs = payload.elapsed_ms || 0;
    $("history-modal-title").textContent = `${direction.toUpperCase()} · Years ${payload.total_years}`;
    $("history-meta-text").textContent = `symbol ${payload.symbol} · total_years ${payload.total_years} · rows ${state.historyState.rows.length} · API ${payload.elapsed_ms} ms`;

    renderHistoryTable();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    $("history-loading").classList.add("hidden");
  }
}

function renderHistoryTable() {
  const { direction, rows, sortKey, sortDir, card } = state.historyState;
  const cols = getHistoryColumns(direction);
  const pctKey = `${direction}_percent`;

  const sorted = [...rows].sort((a, b) => {
    const av = a[sortKey];
    const bv = b[sortKey];
    let cmp = 0;
    if (typeof av === "number" && typeof bv === "number") {
      cmp = av - bv;
    } else {
      cmp = String(av).localeCompare(String(bv));
    }
    return sortDir === "asc" ? cmp : -cmp;
  });

  $("history-thead").innerHTML = `<tr>${cols
    .map((c) => {
      const arrow = c.key === sortKey ? (sortDir === "asc" ? " ▲" : " ▼") : "";
      return `<th class="${c.num ? "num" : ""}" data-sort-key="${c.key}">${c.label}${arrow}</th>`;
    })
    .join("")}</tr>`;

  $("history-tbody").innerHTML = sorted
    .map((row) => {
      const isMatch = card && Number(row[pctKey]) === Number(card.percent);
      const cells = cols
        .map((c) => {
          let v = row[c.key];
          if (c.pct) {
            v = `${v}%`;
          } else if (c.dec !== undefined) {
            v = Number(v).toFixed(c.dec);
          } else if (c.key === "max_direction") {
            const cls = v === "up" ? "badge-up" : "badge-down";
            v = `<span class="badge ${cls}">${v}</span>`;
          }
          return `<td class="${c.num ? "num" : ""}">${v}</td>`;
        })
        .join("");
      return `<tr class="${isMatch ? "highlight-row" : ""}">${cells}</tr>`;
    })
    .join("");
}

$("history-thead").addEventListener("click", (e) => {
  const th = e.target.closest("th[data-sort-key]");
  if (!th) return;
  const key = th.dataset.sortKey;
  if (state.historyState.sortKey === key) {
    state.historyState.sortDir = state.historyState.sortDir === "desc" ? "asc" : "desc";
  } else {
    state.historyState.sortKey = key;
    state.historyState.sortDir = "desc";
  }
  renderHistoryTable();
});

$("history-reload-btn").addEventListener("click", () => {
  openHistoryModal(state.historyState.direction, true, state.historyState.sourceData);
});

$("history-csv-btn").addEventListener("click", () => {
  const { direction, rows, card, sourceData } = state.historyState;
  const cols = getHistoryColumns(direction);
  const header = cols.map((c) => c.label).join(",");
  const lines = rows.map((r) => cols.map((c) => r[c.key]).join(","));
  const csv = [header, ...lines].join("\n");
  const sym = (sourceData || state.lastResponse)?.symbol || "history";
  const filename = `${sym}_${direction}_${card.start_date}_${card.end_date}_20y.csv`;

  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.saveCsv) {
    window.webkit.messageHandlers.saveCsv.postMessage({ filename, csv });
    return;
  }

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
});

// ---------------------------------------------------------------------------
// High-Volume Market Screener (Top 10 HK + Top 10 US + 5 Major Indices)
// ---------------------------------------------------------------------------

const scrState = {
  mode: "auto",
  rankBy: "volume",
  chartDir: "both", // "both" | "max" | "up" | "down"
  chartGrp: "all",  // "all" | "indices" | "hk" | "us"
  chartSortByVol: true,
  lastData: null,
  rowBySymbol: new Map(),
};

const viewTabs = $("view-tabs");
const singleView = $("single-view");
const screenerView = $("screener-view");
const scrStartInput = $("scr-start-input");
const scrEndInput = $("scr-end-input");
const scrStartCalBtn = $("scr-start-cal-btn");
const scrEndCalBtn = $("scr-end-cal-btn");
const scrDaysHint = $("scr-days-hint");
const scrPercentSelect = $("scr-percent-select");
const scrForm = $("screener-form");
const scrSubmitBtn = $("scr-submit-btn");
const scrSubmitLabel = $("scr-submit-label");
const scrRankSwitch = $("scr-rank-switch");
const scrModeSwitch = $("scr-mode-switch");
const scrEmptyState = $("scr-empty-state");
const scrLoadingState = $("scr-loading-state");
const scrResultsContent = $("scr-results-content");
const scrChartSubtitle = $("scr-chart-subtitle");
const scrChartLegend = $("scr-chart-legend");
const scrChartStage = $("scr-chart-stage");
const scrChartDirSwitch = $("scr-chart-dir-switch");
const scrChartGrpSwitch = $("scr-chart-grp-switch");
const scrChartSortBtn = $("scr-chart-sort-btn");
const scrTablesStack = $("scr-tables-stack");

function switchMainView(view) {
  closeCalendar();
  viewTabs.querySelectorAll(".view-tab").forEach((t) => {
    const active = t.dataset.view === view;
    t.classList.toggle("active", active);
    t.setAttribute("aria-selected", String(active));
  });
  singleView.classList.toggle("hidden", view !== "single");
  screenerView.classList.toggle("hidden", view !== "screener");
}

function validateScreenerDates() {
  const days = diffDays(scrStartInput.value, scrEndInput.value);
  if (days === null) {
    scrDaysHint.textContent = "最多 180 天";
    scrDaysHint.classList.remove("invalid");
    scrSubmitBtn.disabled = true;
    return false;
  }
  if (days < 1) {
    scrDaysHint.textContent = `End Date 須晚於 Start Date（現 ${days} 天）`;
    scrDaysHint.classList.add("invalid");
    scrSubmitBtn.disabled = true;
    return false;
  }
  if (days > 180) {
    scrDaysHint.textContent = `最多 180 天（現 ${days} 天）`;
    scrDaysHint.classList.add("invalid");
    scrSubmitBtn.disabled = true;
    return false;
  }
  scrDaysHint.textContent = `最多 180 天（現 ${days} 天）`;
  scrDaysHint.classList.remove("invalid");
  scrSubmitBtn.disabled = false;
  return true;
}

function formatCompactNum(n) {
  const num = Number(n || 0);
  if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
  return String(num);
}

function initScreener() {
  // Populate 100%..5% select
  let opts = "";
  for (let p = 100; p >= 5; p -= 5) {
    opts += `<option value="${p}"${p === 80 ? " selected" : ""}>${p}%${p === 100 ? "（最保守）" : p === 80 ? "（常用）" : ""}</option>`;
  }
  scrPercentSelect.innerHTML = opts;

  // Default to last 53 days
  const today = todayIso();
  scrStartInput.value = addCalendarDays(today, -53);
  scrEndInput.value = today;
  validateScreenerDates();

  viewTabs.addEventListener("click", (e) => {
    const btn = e.target.closest(".view-tab");
    if (!btn) return;
    switchMainView(btn.dataset.view);
  });

  scrStartInput.addEventListener("click", () => openCalendar("scr-start"));
  scrEndInput.addEventListener("click", () => openCalendar("scr-end"));
  scrStartCalBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (calState.open && calState.target === "scr-start") closeCalendar();
    else openCalendar("scr-start");
  });
  scrEndCalBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (calState.open && calState.target === "scr-end") closeCalendar();
    else openCalendar("scr-end");
  });
  [scrStartInput, scrEndInput].forEach((el) => {
    el.addEventListener("input", validateScreenerDates);
    el.addEventListener("change", validateScreenerDates);
  });

  scrPercentSelect.addEventListener("change", () => {
    if (scrState.lastData && validateScreenerDates()) {
      runScreenerQuery();
    }
  });

  scrRankSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest(".mode-btn");
    if (!btn) return;
    scrRankSwitch.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    scrState.rankBy = btn.dataset.rank;
    if (scrState.lastData) runScreenerQuery();
  });

  scrModeSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest(".mode-btn");
    if (!btn) return;
    scrModeSwitch.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    scrState.mode = btn.dataset.mode;
    if (scrState.lastData) runScreenerQuery();
  });

  scrChartDirSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest(".mode-btn");
    if (!btn) return;
    scrChartDirSwitch.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    scrState.chartDir = btn.dataset.cdir;
    renderScreenerChart();
  });

  scrChartGrpSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest(".mode-btn");
    if (!btn) return;
    scrChartGrpSwitch.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    scrState.chartGrp = btn.dataset.cgrp;
    renderScreenerChart();
  });

  scrChartSortBtn.addEventListener("click", () => {
    scrState.chartSortByVol = !scrState.chartSortByVol;
    scrChartSortBtn.textContent = scrState.chartSortByVol ? "排序：按波幅高低" : "排序：按成交排名";
    renderScreenerChart();
  });

  scrForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runScreenerQuery();
  });

  scrChartStage.addEventListener("click", (e) => {
    const rowEl = e.target.closest("[data-scr-chart-sym]");
    if (!rowEl) return;
    const sym = rowEl.dataset.scrChartSym;
    const item = scrState.rowBySymbol.get(sym);
    if (!item) return;
    const dir = scrState.chartDir === "up" || scrState.chartDir === "down" ? scrState.chartDir : "max";
    openChartModal(dir, buildSinglePayloadFromScreenerItem(item));
  });

  scrTablesStack.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-scr-act]");
    if (!btn) return;
    const act = btn.dataset.scrAct;
    const sym = btn.dataset.sym;
    const item = scrState.rowBySymbol.get(sym);
    if (!item) return;
    const payload = buildSinglePayloadFromScreenerItem(item);

    if (act === "chart") {
      openChartModal("max", payload);
    } else if (act === "history") {
      openHistoryModal("max", false, payload);
    } else if (act === "detail") {
      switchMainView("single");
      symbolInput.value = item.symbol;
      startDateInput.value = scrState.lastData.start_date;
      endDateInput.value = scrState.lastData.end_date;
      state.percents = Array.from({ length: 20 }, (_, i) => 100 - i * 5);
      state.selectedPercent = Number(scrState.lastData.percent);
      percentBtnText.textContent = `${state.selectedPercent}%`;
      percentBtn.classList.remove("placeholder");
      getDateValidation();
      updateSubmitState();
      state.lastResponse = payload;
      renderResults(payload);
    }
  });
}

function buildSinglePayloadFromScreenerItem(item) {
  const d = scrState.lastData;
  return {
    elapsed_ms: d.elapsed_ms,
    symbol: item.symbol,
    exchange_badge: item.exchange_badge,
    start_date: d.start_date,
    end_date: d.end_date,
    days: d.days,
    percent: d.percent,
    mode: d.mode,
    latest_bar_date: item.latest_bar_date,
    up: item.up,
    down: item.down,
    max: item.max,
  };
}

async function runScreenerQuery() {
  if (!validateScreenerDates()) return;
  scrEmptyState.classList.add("hidden");
  scrResultsContent.classList.add("hidden");
  scrLoadingState.classList.remove("hidden");
  scrSubmitBtn.disabled = true;
  scrSubmitLabel.textContent = "掃描中…";

  try {
    const data = await engine().screener({
      start_date: scrStartInput.value,
      end_date: scrEndInput.value,
      percent: scrPercentSelect.value,
      mode: scrState.mode,
      rank_by: scrState.rankBy,
    });

    scrState.lastData = data;
    scrState.rowBySymbol.clear();
    [...(data.indices || []), ...(data.hk_top10 || []), ...(data.us_top10 || [])].forEach((item) => {
      scrState.rowBySymbol.set(item.symbol, item);
    });

    scrLoadingState.classList.add("hidden");
    scrResultsContent.classList.remove("hidden");

    const totalCount = (data.indices?.length || 0) + (data.hk_top10?.length || 0) + (data.us_top10?.length || 0);
    scrChartSubtitle.textContent = `區間 ${data.start_date} → ${data.end_date}（${data.days} 天）· ${data.percent}% 歷史波幅 · 共 ${totalCount} 隻（API ${data.elapsed_ms} ms）`;
    renderScreenerChart();
    renderScreenerTables();
  } catch (err) {
    scrLoadingState.classList.add("hidden");
    scrEmptyState.classList.remove("hidden");
    showToast(err.message, true);
  } finally {
    scrSubmitLabel.textContent = "開始掃描 (25 隻)";
    validateScreenerDates();
  }
}

function getScreenerChartItems() {
  const d = scrState.lastData;
  if (!d) return [];
  const tag = (arr, grpLabel) => (arr || []).map((x) => ({ ...x, _grp: grpLabel }));
  let list = [];
  if (scrState.chartGrp === "all" || scrState.chartGrp === "indices") list = list.concat(tag(d.indices, "指數"));
  if (scrState.chartGrp === "all" || scrState.chartGrp === "hk") list = list.concat(tag(d.hk_top10, "港股"));
  if (scrState.chartGrp === "all" || scrState.chartGrp === "us") list = list.concat(tag(d.us_top10, "美股"));

  if (scrState.chartSortByVol) {
    const dir = scrState.chartDir;
    const score = (x) => {
      if (dir === "up") return x.up?.volatility || 0;
      if (dir === "down") return x.down?.volatility || 0;
      if (dir === "max") return x.max?.volatility || 0;
      return Math.max(x.up?.volatility || 0, x.down?.volatility || 0);
    };
    list.sort((a, b) => score(b) - score(a));
  }
  return list;
}

function renderScreenerChart() {
  const items = getScreenerChartItems();
  const dir = scrState.chartDir;
  if (!items.length) {
    scrChartStage.innerHTML = `<div class="combo-empty">沒有符合條件的數據</div>`;
    return;
  }

  // Legend
  if (dir === "both") {
    scrChartLegend.innerHTML = `
      <span class="leg-item"><span class="leg-dot" style="background:#dc2626"></span>跌波幅 DOWN (%)</span>
      <span class="leg-item"><span class="leg-dot" style="background:#16a34a"></span>升波幅 UP (%)</span>
      <span class="meta-text">點擊任意長條可開啟 TradingView K 線圖</span>`;
  } else {
    const map = {
      max:  { c: "#7c3aed", t: "最大波幅 MAX (%)" },
      up:   { c: "#16a34a", t: "升波幅 UP (%)" },
      down: { c: "#dc2626", t: "跌波幅 DOWN (%)" },
    };
    scrChartLegend.innerHTML = `
      <span class="leg-item"><span class="leg-dot" style="background:${map[dir].c}"></span>${map[dir].t}</span>
      <span class="meta-text">點擊任意長條可開啟 TradingView K 線圖</span>`;
  }

  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  const textCol = isDark ? "#e2e8f0" : "#1e293b";
  const mutedCol = isDark ? "#94a3b8" : "#64748b";
  const gridCol = isDark ? "rgba(148,163,184,0.14)" : "rgba(148,163,184,0.22)";

  const width = Math.max(760, scrChartStage.clientWidth || 980);
  const rowH = 34;
  const topPad = 24;
  const botPad = 20;
  const leftW = 205;
  const rightW = 92;
  const plotW = width - leftW - rightW;
  const height = topPad + items.length * rowH + botPad;

  const shortLabel = (item) => {
    const firstWord = (item.name || "").split(" ")[0];
    return `${item.symbol} ${firstWord}`.slice(0, 18);
  };

  let svgBody = "";

  if (dir === "both") {
    // Diverging butterfly chart: Left = DOWN (red), Right = UP (green)
    const maxPct = Math.max(
      ...items.map((x) => Math.max((x.up?.volatility || 0) * 100, (x.down?.volatility || 0) * 100)),
      2
    );
    const halfW = plotW / 2 - 42;
    const midX = leftW + plotW / 2;

    svgBody += `<line x1="${midX}" y1="${topPad - 8}" x2="${midX}" y2="${height - botPad}" stroke="${gridCol}" stroke-width="1.5"/>`;
    svgBody += `<text x="${midX - 8}" y="${topPad - 10}" text-anchor="end" font-size="11" font-weight="700" fill="#dc2626">← 跌波幅 DOWN</text>`;
    svgBody += `<text x="${midX + 8}" y="${topPad - 10}" text-anchor="start" font-size="11" font-weight="700" fill="#16a34a">升波幅 UP →</text>`;

    items.forEach((item, idx) => {
      const y = topPad + idx * rowH;
      const dnPct = (item.down?.volatility || 0) * 100;
      const upPct = (item.up?.volatility || 0) * 100;
      const dnW = Math.max(2, (dnPct / maxPct) * halfW);
      const upW = Math.max(2, (upPct / maxPct) * halfW);
      const badgeBg = item._grp === "港股" ? "rgba(94,114,228,0.16)" : item._grp === "美股" ? "rgba(22,163,74,0.16)" : "rgba(124,58,237,0.16)";
      const badgeFg = item._grp === "港股" ? "#5e72e4" : item._grp === "美股" ? "#16a34a" : "#7c3aed";

      svgBody += `
        <g class="scr-svg-row" data-scr-chart-sym="${item.symbol}">
          <rect class="scr-row-bg" x="0" y="${y}" width="${width}" height="${rowH}" rx="6" fill="transparent"/>
          <rect x="6" y="${y + 8}" width="32" height="18" rx="5" fill="${badgeBg}"/>
          <text x="22" y="${y + 20}" text-anchor="middle" font-size="10" font-weight="700" fill="${badgeFg}">${item._grp}</text>
          <text x="45" y="${y + 21}" font-size="12" font-weight="700" fill="${textCol}">${shortLabel(item)}</text>
          <rect x="${midX - dnW}" y="${y + 7}" width="${dnW}" height="20" rx="4" fill="#dc2626" opacity="0.86"/>
          <text x="${midX - dnW - 6}" y="${y + 21}" text-anchor="end" font-size="11" font-weight="700" fill="#dc2626">-${dnPct.toFixed(2)}%</text>
          <rect x="${midX}" y="${y + 7}" width="${upW}" height="20" rx="4" fill="#16a34a" opacity="0.86"/>
          <text x="${midX + upW + 6}" y="${y + 21}" text-anchor="start" font-size="11" font-weight="700" fill="#16a34a">+${upPct.toFixed(2)}%</text>
          <text x="${width - 10}" y="${y + 21}" text-anchor="end" font-size="11" fill="${mutedCol}">${formatCompactNum(item.volume)}</text>
        </g>`;
    });
  } else {
    const color = dir === "up" ? "#16a34a" : dir === "down" ? "#dc2626" : "#7c3aed";
    const maxPct = Math.max(...items.map((x) => ((x[dir]?.volatility || 0) * 100)), 2);

    // 4 vertical gridlines
    [0.25, 0.5, 0.75, 1.0].forEach((f) => {
      const gx = leftW + f * (plotW - 56);
      svgBody += `<line x1="${gx}" y1="${topPad - 4}" x2="${gx}" y2="${height - botPad}" stroke="${gridCol}" stroke-dasharray="3 3"/>`;
      svgBody += `<text x="${gx}" y="${topPad - 8}" text-anchor="middle" font-size="10.5" fill="${mutedCol}">${(maxPct * f).toFixed(1)}%</text>`;
    });

    items.forEach((item, idx) => {
      const y = topPad + idx * rowH;
      const pct = (item[dir]?.volatility || 0) * 100;
      const bw = Math.max(3, (pct / maxPct) * (plotW - 56));
      const sign = dir === "up" ? "+" : dir === "down" ? "-" : "±";
      const badgeBg = item._grp === "港股" ? "rgba(94,114,228,0.16)" : item._grp === "美股" ? "rgba(22,163,74,0.16)" : "rgba(124,58,237,0.16)";
      const badgeFg = item._grp === "港股" ? "#5e72e4" : item._grp === "美股" ? "#16a34a" : "#7c3aed";

      svgBody += `
        <g class="scr-svg-row" data-scr-chart-sym="${item.symbol}">
          <rect class="scr-row-bg" x="0" y="${y}" width="${width}" height="${rowH}" rx="6" fill="transparent"/>
          <rect x="6" y="${y + 8}" width="32" height="18" rx="5" fill="${badgeBg}"/>
          <text x="22" y="${y + 20}" text-anchor="middle" font-size="10" font-weight="700" fill="${badgeFg}">${item._grp}</text>
          <text x="45" y="${y + 21}" font-size="12" font-weight="700" fill="${textCol}">${shortLabel(item)}</text>
          <rect x="${leftW}" y="${y + 7}" width="${bw}" height="20" rx="4" fill="${color}" opacity="0.88"/>
          <text x="${leftW + bw + 7}" y="${y + 21}" font-size="11.5" font-weight="700" fill="${color}">${sign}${pct.toFixed(2)}%</text>
          <text x="${width - 10}" y="${y + 21}" text-anchor="end" font-size="11" fill="${mutedCol}">${formatCompactNum(item.volume)}</text>
        </g>`;
    });
  }

  scrChartStage.innerHTML = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="display:block;max-width:100%;height:auto">${svgBody}</svg>`;
}

function miniStatusText(card) {
  if (!card) return "";
  if (card.is_future) return "未開始";
  if (card.status === "instant_win") return "已中-首日";
  if (card.status === "win") return "已中";
  if (card.status === "in_progress") return "進行中";
  return "唔中";
}

function renderScreenerVolCell(card, dir) {
  if (!card) return "-";
  const pct = (card.volatility * 100).toFixed(2);
  const sign = dir === "up" ? "+" : dir === "down" ? "-" : "±";
  let sub = "";
  if (card.is_future) {
    sub = `未開始 (${card.start_date.slice(5)})`;
  } else if (dir === "up") {
    sub = `↑ ${formatNum(card.target.up, 2)} · ${miniStatusText(card)}`;
  } else if (dir === "down") {
    sub = `↓ ${formatNum(card.target.down, 2)} · ${miniStatusText(card)}`;
  } else {
    sub = `${formatNum(card.target.up, 2)} / ${formatNum(card.target.down, 2)}`;
  }
  return `<div class="scr-vol-cell"><span class="scr-vol-pct ${dir}">${sign}${pct}%</span><span class="scr-vol-sub">${sub}</span></div>`;
}

function renderScreenerGroupTable(title, badgeText, rows) {
  const rankLabel = scrState.rankBy === "turnover" ? "日成交額" : "日成交量";
  const bodyHtml = (rows || [])
    .map(
      (item) => `
      <tr>
        <td><strong>#${item.rank}</strong></td>
        <td>
          <div class="scr-cell-sym">
            <strong>${item.symbol}</strong>
            <span>${item.name || ""}</span>
          </div>
        </td>
        <td class="num">${formatNum(item.price, 2)}</td>
        <td class="num">${scrState.rankBy === "turnover" ? formatCompactNum(item.turnover) : formatCompactNum(item.volume)}</td>
        <td class="num">${renderScreenerVolCell(item.up, "up")}</td>
        <td class="num">${renderScreenerVolCell(item.down, "down")}</td>
        <td class="num">${renderScreenerVolCell(item.max, "max")}</td>
        <td class="num">
          <div class="scr-row-actions">
            <button type="button" class="scr-mini-btn" data-scr-act="chart" data-sym="${item.symbol}">📈 K線</button>
            <button type="button" class="scr-mini-btn" data-scr-act="history" data-sym="${item.symbol}">📋 20年</button>
            <button type="button" class="scr-mini-btn" data-scr-act="detail" data-sym="${item.symbol}">🔍 詳情</button>
          </div>
        </td>
      </tr>`
    )
    .join("");

  return `
    <section class="card scr-group-card">
      <div class="scr-group-header">
        <h3>${title} <span class="badge badge-indigo">${badgeText}</span></h3>
        <span class="meta-text">點擊「K線」查看 TradingView 走勢圖 · 「詳情」切換至完整三卡檢視</span>
      </div>
      <div class="scr-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>代號 / 名稱</th>
              <th class="num">最新價</th>
              <th class="num">${rankLabel}</th>
              <th class="num">升波幅 UP</th>
              <th class="num">跌波幅 DOWN</th>
              <th class="num">最大波幅 MAX</th>
              <th class="num">操作</th>
            </tr>
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </div>
    </section>`;
}

function renderScreenerTables() {
  const d = scrState.lastData;
  if (!d) return;
  scrTablesStack.innerHTML = [
    renderScreenerGroupTable("🌐 港美主要指數 (HK & US Indices)", `${d.indices?.length || 0} 隻`, d.indices),
    renderScreenerGroupTable("🇭🇰 港股高成交 Top 10 (HKEX)", `Top ${d.hk_top10?.length || 0}`, d.hk_top10),
    renderScreenerGroupTable("🇺🇸 美股高成交 Top 10 (US)", `Top ${d.us_top10?.length || 0}`, d.us_top10),
  ].join("");
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

if (window.ExpectedPriceEngine) {
  window.ExpectedPriceEngine.setDataBaseUrl(new URL("./data/", window.location.href).href);
}

initTheme();
initCalendarControls();
loadSymbols();
initScreener();
