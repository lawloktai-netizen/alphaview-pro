import {
  evaluateOpen,
  evaluateExit,
  hasUsablePosition,
  todayInHongKong,
  exitDateAtThreshold,
  SOP,
} from "./sop-lazy.js";
import {
  MAX_POSITIONS,
  emptyLazyPosition,
  migratePositions,
  canAddPosition,
} from "./positions.js";

const STORAGE_KEY = "option-class-summary-lazy-v1";
const OPEN_KEYS = [
  "priceAboveSma250",
  "sma250Rising",
  "bigRiseSmallPullback",
  "greenBackground",
  "rhythm",
  "isOpenDay",
];

const $ = (id) => document.getElementById(id);

function radioValue(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : "unknown";
}
function setRadio(name, value) {
  const el = document.querySelector(`input[name="${name}"][value="${CSS.escape(value)}"]`)
    || document.querySelector(`input[name="${name}"][value="unknown"]`);
  if (el) el.checked = true;
}

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}
function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore quota / private mode */
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fieldValue(card, field) {
  const el = card.querySelector(`[data-field="${field}"]`);
  if (!el) return "";
  return el.type === "text" ? el.value.trim() : el.value;
}

function setField(card, field, value) {
  const el = card.querySelector(`[data-field="${field}"]`);
  if (el) el.value = value ?? "";
}

function readPositionsFromDom() {
  return [...document.querySelectorAll("#position-list .pos-card")].map((card) => ({
    symbol: fieldValue(card, "symbol"),
    expiry: fieldValue(card, "expiry"),
    credit: fieldValue(card, "credit"),
    closeCost: fieldValue(card, "closeCost"),
    contracts: fieldValue(card, "contracts"),
  }));
}

function readOpen() {
  return {
    priceAboveSma250: radioValue("priceAboveSma250"),
    sma250Rising: radioValue("sma250Rising"),
    bigRiseSmallPullback: radioValue("bigRiseSmallPullback"),
    greenBackground: radioValue("greenBackground"),
    rhythm: radioValue("rhythm"),
    isOpenDay: radioValue("isOpenDay"),
    underlying: $("underlying").value,
    dte: $("dte").value,
    delta: $("delta").value,
    width: $("width").value,
  };
}

function applyOpen(open = {}) {
  for (const key of OPEN_KEYS) {
    if (open[key]) setRadio(key, open[key]);
  }
  $("underlying").value = open.underlying || "";
  $("dte").value = open.dte ?? "";
  $("delta").value = open.delta ?? "";
  $("width").value = open.width ?? "";
}

function positionTitle(pos, index) {
  const name = (pos.symbol || "").trim();
  return name ? `持倉 ${index + 1} · ${name}` : `持倉 ${index + 1}`;
}

function buildPositionCard(pos, index, total) {
  const i = index;
  const card = document.createElement("article");
  card.className = "pos-card";
  card.dataset.index = String(i);
  card.innerHTML = `
    <div class="pos-card-head">
      <h3>${escapeHtml(positionTitle(pos, i))}</h3>
      <div class="actions">
        <button type="button" class="secondary" data-action="clear">清空／重用</button>
        <button type="button" class="secondary btn-remove" data-action="remove" ${total <= 1 ? "hidden" : ""}>刪除</button>
      </div>
    </div>
    <div class="fields">
      <div class="field">
        <label for="pos-${i}-symbol">標的</label>
        <input id="pos-${i}-symbol" data-field="symbol" type="text" maxlength="16" placeholder="例如 SPY" autocomplete="off">
      </div>
      <div class="field">
        <label for="pos-${i}-expiry">到期日</label>
        <input id="pos-${i}-expiry" data-field="expiry" type="date">
      </div>
      <div class="field">
        <label for="pos-${i}-exit21">21日離場日期</label>
        <output id="pos-${i}-exit21" data-field="exit21" for="pos-${i}-expiry" data-state="unknown">未能核實</output>
        <span class="help" data-field="exit21-help">由到期日減 21 個曆日自動計算（香港時間），對應 SOP「到期日剩餘21日離場」。不可手改。</span>
      </div>
      <div class="field">
        <label for="pos-${i}-credit">開倉淨收權利金</label>
        <input id="pos-${i}-credit" data-field="credit" type="number" inputmode="decimal" min="0" step="0.01" placeholder="例如 1.20">
        <span class="help">同一價差的開倉淨收</span>
      </div>
      <div class="field">
        <label for="pos-${i}-close">現時平倉成本</label>
        <input id="pos-${i}-close" data-field="closeCost" type="number" inputmode="decimal" min="0" step="0.01" placeholder="現時價差報價">
        <span class="help">平倉要付回的成本或現時報價</span>
      </div>
      <div class="field">
        <label for="pos-${i}-contracts">張數（可選）</label>
        <input id="pos-${i}-contracts" data-field="contracts" type="number" inputmode="decimal" min="0" step="1" placeholder="可留空">
        <span class="help">不影響官方離場判斷</span>
      </div>
    </div>
  `;
  setField(card, "symbol", pos.symbol);
  setField(card, "expiry", pos.expiry);
  setField(card, "credit", pos.credit);
  setField(card, "closeCost", pos.closeCost);
  setField(card, "contracts", pos.contracts);
  return card;
}

function rebuildPositionCards(positions) {
  const list = $("position-list");
  list.innerHTML = "";
  const total = positions.length;
  positions.forEach((pos, i) => list.append(buildPositionCard(pos, i, total)));
}

function updateAddButton(count) {
  const btn = $("add-pos");
  const note = $("add-pos-note");
  const atMax = count >= MAX_POSITIONS;
  btn.disabled = atMax;
  note.hidden = !atMax;
}

function updateCardChrome(positions) {
  const cards = document.querySelectorAll("#position-list .pos-card");
  cards.forEach((card, i) => {
    const title = card.querySelector("h3");
    if (title) title.textContent = positionTitle(positions[i] || {}, i);
    const remove = card.querySelector('[data-action="remove"]');
    if (remove) remove.hidden = positions.length <= 1;
  });
  updateAddButton(positions.length);
}

function renderExit21Date(card, expiry, todayYmd) {
  const el = card.querySelector('[data-field="exit21"]');
  const help = card.querySelector('[data-field="exit21-help"]');
  if (!el || !help) return;
  const ymd = exitDateAtThreshold(expiry);
  if (!ymd) {
    el.textContent = "未能核實";
    el.dataset.state = "unknown";
    help.textContent = "請先填有效到期日。此欄由到期日減 21 個曆日自動計算，不會估日期。不可手改。";
    return;
  }
  el.textContent = "";
  el.append(ymd);
  if (todayYmd && ymd < todayYmd) {
    const hint = document.createElement("span");
    hint.className = "past-hint";
    hint.textContent = "已過 21 日離場日期";
    el.append(" ", hint);
    el.dataset.state = "past";
    help.textContent = "仍然顯示該日期作為對照。這是按課程 SOP 做的紀律檢查，不是買賣或平倉指示。";
  } else {
    el.dataset.state = "ok";
    help.textContent = "由到期日減 21 個曆日自動計算（香港時間日曆），對應 SOP「到期日剩餘21日離場」。不可手改。";
  }
}

function renderOpen(result) {
  const tone = result.result === "符合開倉條件" ? "ok"
    : result.result === "參數不符" ? "fail"
    : "idle";
  const badge = tone;
  const reasons = result.reasons.length
    ? `<ul class="plain">${result.reasons.map((r) => `<li><b>${escapeHtml(r.group)}</b>：${escapeHtml(r.text)}</li>`).join("")}</ul>`
    : `<p class="reason">趨勢、時機、參數三組都符合懶人版 SOP 開倉條件。</p>`;
  $("open-result").dataset.tone = tone;
  $("open-result").innerHTML = `
    <div class="badge-row"><span class="badge ${badge}">${escapeHtml(result.result)}</span></div>
    ${reasons}
    <p class="disclaimer">這是開倉前紀律檢查，不是建議開倉或下單。離場規則見第 3 步。</p>
  `;
}

function exitCardHtml(exit, pos, index) {
  const title = escapeHtml(positionTitle(pos, index));
  if (!exit.hasPosition) {
    return `<article class="pos-card exit-card">
      <div class="pos-card-head"><h3>${title}</h3></div>
      <div class="empty-exit">尚未記錄此段持倉，因此不顯示離場狀態。若你有倉，請先在第 2 步填入到期日、開倉淨收權利金與現時平倉成本。</div>
    </article>`;
  }
  const blocks = exit.statuses.map((s) => `
    <div class="status-block">
      <div class="badge-row"><span class="badge ${escapeHtml(s.tone)}">${escapeHtml(s.label)}</span></div>
      ${s.compare ? `<p class="compare">${escapeHtml(s.compare)}</p>` : ""}
      <p class="reason">${escapeHtml(s.reason)}</p>
    </div>
  `).join("");
  const sources = `<ul class="source-list">${exit.sources.map((s) => `<li>來源：<b>${escapeHtml(s.file)}</b>　${escapeHtml(s.detail)}</li>`).join("")}</ul>`;
  const note = exit.twentyDayNote ? `<p class="note-box">${escapeHtml(exit.twentyDayNote)}</p>` : "";
  const outer = exit.statuses.some((s) => s.tone === "must") ? "fail"
    : exit.statuses.some((s) => s.tone === "consider") ? "consider"
    : exit.statuses.some((s) => s.tone === "unknown") ? "unknown"
    : "idle";
  return `<article class="pos-card exit-card">
    <div class="pos-card-head"><h3>${title}</h3></div>
    <div class="result" data-tone="${outer}">
      ${blocks}
      ${sources}
      ${note}
      <p class="disclaimer">${escapeHtml(exit.disclaimer)}</p>
    </div>
  </article>`;
}

function renderExits(positions, todayYmd) {
  $("exit-result").innerHTML = positions.map((pos, i) => {
    const usable = hasUsablePosition(pos);
    const exit = evaluateExit(usable ? { ...pos, hasPosition: true } : { hasPosition: false }, todayYmd);
    return exitCardHtml(exit, pos, i);
  }).join("");
}

function persistAndPaint(rebuild = false) {
  const open = readOpen();
  const positions = readPositionsFromDom();
  saveState({ open, positions });
  if (rebuild) {
    rebuildPositionCards(positions);
  } else {
    updateCardChrome(positions);
  }
  const today = todayInHongKong();
  $("today-chip").textContent = `${today.weekdayZh} · ${today.ymd}（香港時間）`;
  updateTimingHint(today);
  renderOpen(evaluateOpen(open));
  document.querySelectorAll("#position-list .pos-card").forEach((card, i) => {
    renderExit21Date(card, positions[i]?.expiry, today.ymd);
  });
  renderExits(positions, today.ymd);
}

function updateTimingHint(today) {
  const rhythm = radioValue("rhythm");
  const mon = today.isMonday ? "今日是星期一" : `今日是${today.weekdayZh}，並非星期一`;
  const extra = rhythm === "mixed"
    ? "你選擇了與進階版混合打，開倉日改為兩星期一次，請自行確認距上次開倉是否已滿兩星期。"
    : "懶人版固定逢星期一開倉；系統不會因為星期自動替你勾選。";
  $("timing-hint").textContent = `${mon}（${today.ymd}，Asia/Hong_Kong）。${extra}`;
}

function addPosition() {
  const positions = readPositionsFromDom();
  if (!canAddPosition(positions)) return;
  positions.push(emptyLazyPosition());
  saveState({ open: readOpen(), positions });
  rebuildPositionCards(positions);
  persistAndPaint();
}

function clearPosition(index) {
  const positions = readPositionsFromDom();
  if (!positions[index]) return;
  positions[index] = emptyLazyPosition();
  const cards = document.querySelectorAll("#position-list .pos-card");
  const card = cards[index];
  if (card) {
    setField(card, "symbol", "");
    setField(card, "expiry", "");
    setField(card, "credit", "");
    setField(card, "closeCost", "");
    setField(card, "contracts", "");
  }
  persistAndPaint();
}

function removePosition(index) {
  const positions = readPositionsFromDom();
  if (positions.length <= 1) return;
  positions.splice(index, 1);
  saveState({ open: readOpen(), positions });
  rebuildPositionCards(positions);
  persistAndPaint();
}

function resetOpen() {
  for (const key of ["priceAboveSma250","sma250Rising","bigRiseSmallPullback","greenBackground","isOpenDay"]) {
    setRadio(key, "unknown");
  }
  setRadio("rhythm", "monday");
  $("underlying").value = "";
  $("dte").value = "";
  $("delta").value = "";
  $("width").value = "";
  persistAndPaint();
}

function fillWidthHint() {
  const und = $("underlying").value;
  const expected = SOP.widthByUnderlying[und];
  if (expected && !$("width").value) $("width").value = String(expected);
}

document.addEventListener("DOMContentLoaded", () => {
  const state = migratePositions(loadState(), emptyLazyPosition);
  applyOpen(state.open);
  rebuildPositionCards(state.positions);
  document.querySelector("main").addEventListener("change", (ev) => {
    if (ev.target && ev.target.id === "underlying") fillWidthHint();
    persistAndPaint();
  });
  document.querySelector("main").addEventListener("input", () => persistAndPaint());
  $("reset-open").addEventListener("click", resetOpen);
  $("add-pos").addEventListener("click", addPosition);
  $("position-list").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const card = ev.target.closest(".pos-card");
    if (!card) return;
    const index = Number(card.dataset.index);
    if (btn.dataset.action === "clear") clearPosition(index);
    if (btn.dataset.action === "remove") removePosition(index);
  });
  persistAndPaint();
});
