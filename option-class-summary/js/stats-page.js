const PAGE_INFO = {
  "/alphaview-pro/option-class-summary/": { label: "總覽", blurb: "進入懶人版、進階版同統計的首頁" },
  "/alphaview-pro/option-class-summary/lazy/": { label: "懶人版", blurb: "指數收租開倉檢查同持倉離場判斷" },
  "/alphaview-pro/option-class-summary/advanced/": { label: "進階版", blurb: "升勢／跌勢波段開倉檢查同持倉離場判斷" },
  "/alphaview-pro/option-class-summary/strategies/": { label: "策略卡", blurb: "各策略與 SOP、講義的對照說明" },
  "/alphaview-pro/option-class-summary/strategies/bull-put/": { label: "牛市看跌價差", blurb: "指數收租與升勢波段會用到的看好價差" },
  "/alphaview-pro/option-class-summary/strategies/bear-call/": { label: "熊市看漲價差", blurb: "進階版跌勢會用到的看淡價差" },
  "/alphaview-pro/option-class-summary/strategies/long-call/": { label: "認購期權多頭", blurb: "L7 升勢波段的買入認購說明" },
  "/alphaview-pro/option-class-summary/strategies/bull-call/": { label: "牛市看漲價差", blurb: "L7 升勢波段的付費看好價差" },
  "/alphaview-pro/option-class-summary/strategies/long-put/": { label: "認沽期權多頭", blurb: "L6 跌勢波段的買入認沽說明" },
  "/alphaview-pro/option-class-summary/strategies/bear-put/": { label: "熊市看跌價差", blurb: "L6 跌勢波段的付費看淡價差" },
  "/alphaview-pro/option-class-summary/strategies/iron-condor/": { label: "鐵兀鷹", blurb: "L10 把牛市看跌價差與熊市看漲價差疊在一起" },
  "/alphaview-pro/option-class-summary/strategies/iron-fly/": { label: "鐵蝴蝶", blurb: "舊站有這張卡，但 L10 未見獨立章節" },
  "/alphaview-pro/option-class-summary/strategies/short-strangle/": { label: "短跨", blurb: "舊站有這張卡，但 L10 未見獨立章節" },
  "/alphaview-pro/option-class-summary/strategies/short-put/": { label: "賣出認沽", blurb: "滾輪第一步：收租，並預備資金接貨" },
  "/alphaview-pro/option-class-summary/strategies/covered-call/": { label: "備兌認購", blurb: "滾輪第三步：已持有正股後再賣出認購" },
  "/alphaview-pro/option-class-summary/strategies/collar/": { label: "領口", blurb: "持有正股，再買 Put 做保險、賣 Call 抵消保費" },
  "/alphaview-pro/option-class-summary/calc/": { label: "期權計算機", blurb: "Short Put 年利率，全部離線計算" },
  "/alphaview-pro/option-class-summary/pnl/": { label: "損益圖", blurb: "策略損益圖與希臘值，全部離線計算" },
  "/alphaview-pro/option-class-summary/wheel/": { label: "風火輪", blurb: "賣出認沽到備兌認購一圈的離線計算" },
  "/alphaview-pro/option-class-summary/momentum/": { label: "動能", blurb: "標普、納指、道指成分股收市快照，開市只更新現價" },
  "/alphaview-pro/option-class-summary/reports/": { label: "盤前／盤後報告", blurb: "客戶版盤前報告與盤後總結的入口，連到 Notion 與最新 PDF" },
  "/alphaview-pro/option-class-summary/reports/pre/": { label: "盤前報告", blurb: "客戶版盤前報告入口，連到 Notion 與最新 PDF" },
  "/alphaview-pro/option-class-summary/reports/post/": { label: "盤後總結", blurb: "客戶版盤後總結入口，連到 Notion 與最新 PDF" },
  "/alphaview-pro/option-class-summary/stats/": { label: "統計", blurb: "各頁瀏覽次數" },
};

function describePage(path) {
  if (PAGE_INFO[path]) return PAGE_INFO[path];
  return {
    label: "其他頁面",
    blurb: "這是尚未單獨說明的頁面瀏覽紀錄。",
  };
}

function formatHk(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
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

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pageRow(path, views) {
  const info = describePage(path);
  const href = path && path.startsWith("/") ? path : "/";
  const shown = Number.isFinite(views) && views > 0 ? String(views) : "尚未有記錄";
  return `<tr><th scope="row"><a class="stats-page-link" href="${escapeHtml(href)}"><span class="stats-page-name">${escapeHtml(info.label)}</span><span class="stats-page-blurb">${escapeHtml(info.blurb)}</span></a></th><td class="num">${shown}</td></tr>`;
}

function render(data) {
  const status = document.getElementById("stats-status");
  const body = document.getElementById("stats-body");
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const started = formatHk(data.started_at);
  const asOf = formatHk(data.as_of);
  const source = data.source || "Cloudflare Pages Function + KV";
  const bits = [];
  bits.push(`<p>開始統計：<strong>${started || "尚未標明"}</strong></p>`);
  if (asOf) bits.push(`<p>數字截至：${asOf}</p>`);
  bits.push(`<p>來源：${escapeHtml(source)}</p>`);
  status.className = "stats-meta";
  status.innerHTML = bits.join("");

  if (!pages.length) {
    body.innerHTML = `<tr><td colspan="2">尚未有記錄</td></tr>`;
    ensureNote("empty", "開始統計之後尚未有記錄。");
    return;
  }

  body.innerHTML = pages.map((p) => pageRow(p.path || "", Number.isFinite(p.views) ? p.views : 0)).join("");

  const total = pages.reduce((n, p) => n + (Number.isFinite(p.views) ? p.views : 0), 0);
  if (total === 0) {
    ensureNote("empty", "開始統計之後尚未有記錄，各頁累計仍為 0。");
  } else {
    clearNote();
  }
}

function ensureNote(kind, text) {
  let el = document.getElementById("stats-note");
  if (!el) {
    el = document.createElement("p");
    el.id = "stats-note";
    const tableWrap = document.querySelector(".stats-table-wrap");
    tableWrap.insertAdjacentElement("beforebegin", el);
  }
  el.className = kind === "error" ? "stats-error" : "stats-empty";
  el.textContent = text;
}

function clearNote() {
  const el = document.getElementById("stats-note");
  if (el) el.remove();
}

function renderError(message) {
  const status = document.getElementById("stats-status");
  status.className = "stats-meta";
  status.innerHTML = "<p>未能讀取伺服器記錄，因此不顯示數字。</p>";
  document.getElementById("stats-body").innerHTML = `<tr><td colspan="2">無法載入</td></tr>`;
  ensureNote("error", message);
}

async function loadStats() {
  try {
    const res = await fetch("/alphaview-pro/option-class-summary/api/stats", { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || data.error) {
      renderError((data && data.error) || `讀取失敗（HTTP ${res.status}）`);
      return;
    }
    render(data);
  } catch (err) {
    renderError("讀取失敗，請稍後再試。");
  }
}

document.getElementById("stats-refresh").addEventListener("click", () => {
  document.getElementById("stats-status").textContent = "正在讀取真實記錄…";
  loadStats();
});

loadStats();
