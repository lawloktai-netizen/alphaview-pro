import {
  evaluateOpen,
  evaluateExit,
  hasUsableAdvancedPosition,
  ADV,
} from "./sop-advanced.js";
import { todayInHongKong } from "./sop-lazy.js";
import {
  MAX_POSITIONS,
  emptyAdvancedPosition,
  migratePositions,
  canAddPosition,
} from "./positions.js";

const STORAGE_KEY = "option-class-summary-advanced-v1";
const OPEN_RADIOS = [
  "direction",
  "priceAboveSma250", "sma250Rising", "bigRiseSmallPullback", "greenBackground",
  "entry1ReclaimSma30", "entry2PullbackCandle", "rangeSteal",
  "priceBelowSma250", "lostSma30", "redBackground",
  "entry1LostSma30", "entry2BounceYin",
];
const POS_RADIOS = ["isRange", "background", "supportBroken", "supportReached", "reclaimedSma30"];

const $ = (id) => document.getElementById(id);

function radioValue(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : "unknown";
}
function setRadio(name, value) {
  const wanted = value || "unknown";
  const el = document.querySelector(`input[name="${name}"][value="${CSS.escape(wanted)}"]`)
    || document.querySelector(`input[name="${name}"][value="unknown"]`)
    || document.querySelector(`input[name="${name}"]`);
  if (el) el.checked = true;
}
function radioIn(card, field) {
  const el = card.querySelector(`[data-field="${field}"]:checked`);
  return el ? el.value : "unknown";
}
function setRadioIn(card, field, value) {
  const wanted = value || "unknown";
  const el = card.querySelector(`[data-field="${field}"][value="${CSS.escape(wanted)}"]`)
    || card.querySelector(`[data-field="${field}"][value="unknown"]`);
  if (el) el.checked = true;
}

function loadState() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {}; }
  catch { return {}; }
}
function saveState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fieldValue(card, field) {
  const el = card.querySelector(`input[data-field="${field}"], select[data-field="${field}"]`);
  if (!el) return "";
  return el.type === "text" || el.tagName === "SELECT" ? String(el.value).trim() : el.value;
}
function setField(card, field, value) {
  const el = card.querySelector(`input[data-field="${field}"], select[data-field="${field}"]`);
  if (el) el.value = value ?? "";
}

function readOpen() {
  const d = radioValue("direction");
  return {
    direction: d === "bull" || d === "bear" ? d : "",
    priceAboveSma250: radioValue("priceAboveSma250"),
    sma250Rising: radioValue("sma250Rising"),
    bigRiseSmallPullback: radioValue("bigRiseSmallPullback"),
    greenBackground: radioValue("greenBackground"),
    entry1ReclaimSma30: radioValue("entry1ReclaimSma30"),
    entry2PullbackCandle: radioValue("entry2PullbackCandle"),
    rangeSteal: radioValue("rangeSteal"),
    priceBelowSma250: radioValue("priceBelowSma250"),
    lostSma30: radioValue("lostSma30"),
    redBackground: radioValue("redBackground"),
    entry1LostSma30: radioValue("entry1LostSma30"),
    entry2BounceYin: radioValue("entry2BounceYin"),
    underlying: $("underlying").value,
    dte: $("dte").value,
    delta: $("delta").value,
    width: $("width").value,
  };
}

function applyOpen(open = {}) {
  for (const key of OPEN_RADIOS) {
    if (open[key]) setRadio(key, open[key]);
  }
  if (!open.direction) {
    document.querySelectorAll('input[name="direction"]').forEach((el) => { el.checked = false; });
  }
  $("underlying").value = open.underlying || "";
  $("dte").value = open.dte ?? "";
  $("delta").value = open.delta ?? "";
  $("width").value = open.width ?? "";
}

function syncOpenBranches() {
  const d = radioValue("direction");
  const bull = d === "bull";
  const bear = d === "bear";
  $("branch-bull").hidden = !bull;
  $("branch-bear").hidden = !bear;
  $("delta-label").textContent = bull ? "Short Put Delta" : bear ? "Short Call Delta" : "Short Put／Call Delta";
}

function readPositionsFromDom() {
  return [...document.querySelectorAll("#position-list .pos-card")].map((card) => {
    const background = radioIn(card, "background");
    return {
      symbol: fieldValue(card, "symbol"),
      direction: fieldValue(card, "direction"),
      expiry: fieldValue(card, "expiry"),
      strike: fieldValue(card, "strike"),
      credit: fieldValue(card, "credit"),
      closeCost: fieldValue(card, "closeCost"),
      contracts: fieldValue(card, "contracts"),
      support: fieldValue(card, "support"),
      spot: fieldValue(card, "spot"),
      isRange: radioIn(card, "isRange"),
      background: background === "red" || background === "green" ? background : "unknown",
      supportBroken: radioIn(card, "supportBroken"),
      supportReached: radioIn(card, "supportReached"),
      reclaimedSma30: radioIn(card, "reclaimedSma30"),
    };
  });
}

function positionTitle(pos, index) {
  const bits = [`持倉 ${index + 1}`];
  if (pos.symbol) bits.push(pos.symbol);
  if (pos.direction === "bull") bits.push("Bull Put");
  if (pos.direction === "bear") bits.push("Bear Call");
  return bits.join(" · ");
}

function radioGroup(i, field, legend, options) {
  const opts = options.map(([value, label]) => (
    `<label><input type="radio" name="${field}-${i}" data-field="${field}" value="${value}"> ${label}</label>`
  )).join("");
  return `<fieldset class="q">
    <legend>${legend}</legend>
    <div class="seg yesno" role="radiogroup" aria-label="${legend}">${opts}</div>
  </fieldset>`;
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
        <input id="pos-${i}-symbol" data-field="symbol" type="text" maxlength="16" placeholder="例如 SPX" autocomplete="off">
      </div>
      <div class="field">
        <label for="pos-${i}-direction">方向／策略</label>
        <select id="pos-${i}-direction" data-field="direction">
          <option value="">請選擇</option>
          <option value="bull">升勢 · Bull Put（淨收）</option>
          <option value="bear">跌勢 · Bear Call（淨收）</option>
        </select>
      </div>
      <div class="field">
        <label for="pos-${i}-expiry">到期日</label>
        <input id="pos-${i}-expiry" data-field="expiry" type="date">
      </div>
      <div class="field">
        <label class="strike-label" for="pos-${i}-strike">短期權行使價</label>
        <input id="pos-${i}-strike" data-field="strike" type="number" inputmode="decimal" step="0.01" placeholder="Short Put／Call">
        <span class="help">用來自動判斷是否穿價</span>
      </div>
      <div class="field">
        <label for="pos-${i}-credit">開倉淨收權利金</label>
        <input id="pos-${i}-credit" data-field="credit" type="number" inputmode="decimal" min="0" step="0.01" placeholder="例如 1.20">
        <span class="help">Bull Put 與 Bear Call 皆為淨收</span>
      </div>
      <div class="field">
        <label for="pos-${i}-close">現時平倉成本</label>
        <input id="pos-${i}-close" data-field="closeCost" type="number" inputmode="decimal" min="0" step="0.01" placeholder="現時價差報價">
      </div>
      <div class="field">
        <label for="pos-${i}-spot">現貨價（可選，自動判穿價）</label>
        <input id="pos-${i}-spot" data-field="spot" type="number" inputmode="decimal" step="0.01" placeholder="現時指數或股價">
      </div>
      <div class="field">
        <label for="pos-${i}-support">重要支持（人手）</label>
        <input id="pos-${i}-support" data-field="support" type="number" inputmode="decimal" step="0.01" placeholder="你預先寫入的支持位">
      </div>
      <div class="field">
        <label for="pos-${i}-contracts">張數（可選）</label>
        <input id="pos-${i}-contracts" data-field="contracts" type="number" inputmode="decimal" min="0" step="1" placeholder="可留空">
        <span class="help">不影響官方離場判斷</span>
      </div>
    </div>
    ${radioGroup(i, "isRange", "是否當橫行區？", [["yes","是"],["no","否"],["unknown","未確認"]])}
    ${radioGroup(i, "background", "目前日線背景（需你自己睇圖）", [["red","紅色"],["green","綠色"],["unknown","未確認"]])}
    <div class="pos-extra extra-bull" hidden>
      ${radioGroup(i, "supportBroken", "價格是否已跌破重要支持？（無現貨價時可人手標）", [["yes","是"],["no","否"],["unknown","未確認"]])}
    </div>
    <div class="pos-extra extra-bear" hidden>
      ${radioGroup(i, "supportReached", "價格是否已到達重要支持？（無現貨價時可人手標）", [["yes","是"],["no","否"],["unknown","未確認"]])}
      ${radioGroup(i, "reclaimedSma30", "價格是否重新站上 SMA30（由紅變綠）？需你自己睇圖。", [["yes","是"],["no","否"],["unknown","未確認"]])}
    </div>
  `;
  setField(card, "symbol", pos.symbol);
  setField(card, "direction", pos.direction);
  setField(card, "expiry", pos.expiry);
  setField(card, "strike", pos.strike);
  setField(card, "credit", pos.credit);
  setField(card, "closeCost", pos.closeCost);
  setField(card, "spot", pos.spot);
  setField(card, "support", pos.support);
  setField(card, "contracts", pos.contracts);
  for (const field of POS_RADIOS) setRadioIn(card, field, pos[field]);
  syncCardExtras(card);
  return card;
}

function syncCardExtras(card) {
  const d = fieldValue(card, "direction");
  const label = card.querySelector(".strike-label");
  if (label) label.textContent = d === "bear" ? "Short Call 行使價" : d === "bull" ? "Short Put 行使價" : "短期權行使價";
  const bull = card.querySelector(".extra-bull");
  const bear = card.querySelector(".extra-bear");
  if (bull) bull.hidden = d !== "bull";
  if (bear) bear.hidden = d !== "bear";
}

function rebuildPositionCards(positions) {
  const list = $("position-list");
  list.innerHTML = "";
  positions.forEach((pos, i) => list.append(buildPositionCard(pos, i, positions.length)));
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
    syncCardExtras(card);
  });
  updateAddButton(positions.length);
}

function renderOpen(result) {
  const tone = result.result === "符合開倉條件" ? "ok"
    : result.result === "參數不符" ? "fail"
    : "idle";
  const reasons = result.reasons.length
    ? `<ul class="plain">${result.reasons.map((r) => `<li><b>${escapeHtml(r.group)}</b>：${escapeHtml(r.text)}</li>`).join("")}</ul>`
    : `<p class="reason">趨勢、進場點、參數都符合進階版 SOP 開倉條件（${result.direction === "bear" ? "跌勢 Bear Call" : "升勢 Bull Put"}）。</p>`;
  $("open-result").dataset.tone = tone;
  $("open-result").innerHTML = `
    <div class="badge-row"><span class="badge ${tone === "ok" ? "ok" : tone === "fail" ? "fail" : "idle"}">${escapeHtml(result.result)}</span></div>
    ${reasons}
    <p class="disclaimer">這是開倉前紀律檢查，不是建議開倉或下單。離場規則見第 3 步。進階版沒有剩餘 21 日離場。</p>
  `;
}

function exitCardHtml(exit, pos, index) {
  const title = escapeHtml(positionTitle(pos, index));
  if (!exit.hasPosition) {
    return `<article class="pos-card exit-card">
      <div class="pos-card-head"><h3>${title}</h3></div>
      <div class="empty-exit">尚未記錄此段持倉，因此不顯示離場狀態。若你有倉，請先在第 2 步填入方向、到期日、權利金與現時平倉成本等資料。</div>
    </article>`;
  }
  const blocks = exit.statuses.map((s) => `
    <div class="status-block">
      <div class="badge-row">
        <span class="badge ${escapeHtml(s.tone)}">${escapeHtml(s.label)}</span>
        ${s.tag ? `<span class="badge tag">${escapeHtml(s.tag)}</span><span class="fine">非交易指令</span>` : ""}
        ${s.about ? `<span class="fine">（${escapeHtml(s.about)}）</span>` : ""}
      </div>
      ${s.compare ? `<p class="compare">${escapeHtml(s.compare)}</p>` : ""}
      <p class="reason">${escapeHtml(s.reason)}</p>
    </div>
  `).join("");
  const sources = `<ul class="source-list">${exit.sources.map((s) => `<li>來源：<b>${escapeHtml(s.file)}</b>　${escapeHtml(s.detail)}</li>`).join("")}</ul>`;
  const fig = exit.figures || {};
  const dteNote = fig.dte !== null && fig.dte !== undefined
    ? `<p class="note-box">剩餘 ${fig.dte < 0 ? `已過期 ${Math.abs(fig.dte)}` : fig.dte} 日（僅供參考，進階版 SOP 沒有剩餘 21 日離場）。到期日 ${fig.expiry || "—"}，今日 ${fig.todayYmd}（香港時間）。</p>`
    : `<p class="note-box">${escapeHtml(exit.no21Note || "進階版 SOP 沒有剩餘 21 日離場。")}</p>`;
  const outer = exit.statuses.some((s) => s.tone === "must") ? "fail"
    : exit.statuses.some((s) => s.tone === "consider") ? "consider"
    : exit.statuses.some((s) => s.tone === "observe") ? "observe"
    : exit.statuses.some((s) => s.tone === "unknown") ? "unknown"
    : "idle";
  return `<article class="pos-card exit-card">
    <div class="pos-card-head"><h3>${title}</h3></div>
    <div class="result" data-tone="${outer}">
      ${blocks}
      ${dteNote}
      ${sources}
      <p class="disclaimer">${escapeHtml(exit.disclaimer)}</p>
    </div>
  </article>`;
}

function renderExits(positions, todayYmd) {
  $("exit-result").innerHTML = positions.map((pos, i) => {
    const usable = hasUsableAdvancedPosition(pos);
    const exit = evaluateExit(usable ? { ...pos, hasPosition: true } : { hasPosition: false }, todayYmd);
    return exitCardHtml(exit, pos, i);
  }).join("");
}

function persistAndPaint(rebuild = false) {
  syncOpenBranches();
  const open = readOpen();
  const positions = readPositionsFromDom();
  saveState({ open, positions });
  if (rebuild) rebuildPositionCards(positions);
  else updateCardChrome(positions);
  const today = todayInHongKong();
  $("today-chip").textContent = `${today.weekdayZh} · ${today.ymd}（香港時間）`;
  renderOpen(evaluateOpen(open));
  renderExits(positions, today.ymd);
}

function addPosition() {
  const positions = readPositionsFromDom();
  if (!canAddPosition(positions)) return;
  positions.push(emptyAdvancedPosition());
  saveState({ open: readOpen(), positions });
  rebuildPositionCards(positions);
  persistAndPaint();
}

function clearPosition(index) {
  const positions = readPositionsFromDom();
  if (!positions[index]) return;
  const empty = emptyAdvancedPosition();
  positions[index] = empty;
  const card = document.querySelectorAll("#position-list .pos-card")[index];
  if (card) {
    for (const field of ["symbol","direction","expiry","strike","credit","closeCost","spot","support","contracts"]) {
      setField(card, field, empty[field]);
    }
    for (const field of POS_RADIOS) setRadioIn(card, field, "unknown");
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
  for (const name of OPEN_RADIOS) {
    if (name === "direction") {
      document.querySelectorAll('input[name="direction"]').forEach((el) => { el.checked = false; });
    } else {
      setRadio(name, "unknown");
    }
  }
  $("underlying").value = "";
  $("dte").value = "";
  $("delta").value = "";
  $("width").value = "";
  persistAndPaint();
}

function fillWidthHint() {
  const und = $("underlying").value;
  const expected = ADV.widthByUnderlying[und];
  if (expected && !$("width").value) $("width").value = String(expected);
}

document.addEventListener("DOMContentLoaded", () => {
  const state = migratePositions(loadState(), emptyAdvancedPosition);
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
