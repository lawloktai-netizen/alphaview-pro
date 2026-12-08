const HUBS = {
  pre: {
    label: "盤前報告",
    hint: "每交易日下午約 18:30 更新（Asia/Hong_Kong）",
    notion: "https://imported-wealth-56e.notion.site/aa7896a18b2a4880ac9c72d9fb64a0e4",
  },
  post: {
    label: "盤後總結",
    hint: "每交易日上午約 05:30 更新（Asia/Hong_Kong）",
    notion: "https://imported-wealth-56e.notion.site/e646c45d0d014b1ea48e5b0554c7c6a7",
  },
};

const $ = (id) => document.getElementById(id);

const state = {
  pane: "pre",
  canRead: false,
};

function paneFromLocation() {
  const path = location.pathname || "";
  if (/\/reports\/post\/?$/.test(path)) return "post";
  if (/\/reports\/pre\/?$/.test(path)) return "pre";
  const q = new URLSearchParams(location.search).get("type");
  if (q === "post" || q === "pre") return q;
  return "pre";
}

function pathFor(pane) {
  return pane === "post" ? "/alphaview-pro/option-class-summary/reports/post/" : "/alphaview-pro/option-class-summary/reports/pre/";
}

function sameOriginPdf(pane) {
  return `/alphaview-pro/option-class-summary/api/report-pdf?type=${encodeURIComponent(pane)}`;
}

function hideViewer() {
  const wrap = $("rep-viewer-wrap");
  const frame = $("rep-viewer");
  if (wrap) wrap.hidden = true;
  if (frame) {
    frame.removeAttribute("src");
    frame.setAttribute("src", "about:blank");
  }
}

function setReadEnabled(on) {
  state.canRead = !!on;
  const open = $("rep-pdf");
  const tab = $("rep-pdf-tab");
  if (open) {
    open.disabled = !on;
    open.setAttribute("aria-disabled", on ? "false" : "true");
  }
  if (tab) {
    tab.hidden = !on;
    if (on) tab.href = sameOriginPdf(state.pane);
    else tab.removeAttribute("href");
  }
}

function showViewer() {
  if (!state.canRead) return;
  const wrap = $("rep-viewer-wrap");
  const frame = $("rep-viewer");
  if (!wrap || !frame) return;
  wrap.hidden = false;
  frame.src = `${sameOriginPdf(state.pane)}&v=${Date.now()}`;
  wrap.scrollIntoView({ behavior: "smooth", block: "start" });
}

function setPane(pane, push) {
  const cfg = HUBS[pane] || HUBS.pre;
  state.pane = pane === "post" ? "post" : "pre";
  document.querySelectorAll("[data-report-pane]").forEach((btn) => {
    const on = btn.getAttribute("data-report-pane") === state.pane;
    btn.classList.toggle("on", on);
    if (on) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
  $("rep-label").textContent = cfg.label;
  $("rep-hint").textContent = cfg.hint;
  $("rep-date").textContent = "讀取中…";
  $("rep-status").textContent = "";
  $("rep-status").hidden = true;
  const notion = $("rep-notion");
  notion.href = cfg.notion;
  notion.textContent = `開啟 Notion 上的${cfg.label}`;
  hideViewer();
  setReadEnabled(false);
  if (push) history.replaceState(null, "", pathFor(state.pane));
  loadDate(state.pane);
}

function loadDate(pane) {
  fetch(`/alphaview-pro/option-class-summary/api/report-pdf?type=${encodeURIComponent(pane)}&json=1`, { cache: "no-store" })
    .then((r) => r.json().catch(() => null).then((j) => ({ okHttp: r.ok, j })))
    .then(({ j }) => {
      if (pane !== state.pane) return;
      const dateEl = $("rep-date");
      const status = $("rep-status");
      const missing = j && (j.error === "NOTION_API_KEY missing" || j.via === "none");
      if (j && j.ok && j.date && j.has_pdf) {
        dateEl.textContent = j.date;
        status.hidden = true;
        status.textContent = "";
        setReadEnabled(true);
        return;
      }
      dateEl.textContent = (j && j.date) || "未能核實";
      setReadEnabled(false);
      hideViewer();
      status.hidden = false;
      if (missing) {
        status.textContent = "尚未綁定 Notion 授權，本站暫時不能在頁內開啟最新 PDF。請改用 Notion 頁閱讀。授權綁定後，同一個按鈕即可在本頁直接閱讀，不必改版面。";
      } else if (j && j.ok && !j.has_pdf) {
        status.textContent = "已找到報告日期，但未能取得 PDF 檔。請改用 Notion 頁。";
      } else {
        status.textContent = "暫時未能核實最新 PDF。請改用 Notion 頁，或稍後再試。";
      }
    })
    .catch(() => {
      if (pane !== state.pane) return;
      $("rep-date").textContent = "未能核實";
      setReadEnabled(false);
      hideViewer();
      const status = $("rep-status");
      status.hidden = false;
      status.textContent = "暫時未能核實最新 PDF。請改用 Notion 頁。";
    });
}

function init() {
  const start = paneFromLocation();
  document.querySelectorAll("[data-report-pane]").forEach((btn) => {
    btn.addEventListener("click", () => setPane(btn.getAttribute("data-report-pane"), true));
  });
  const open = $("rep-pdf");
  if (open) {
    open.addEventListener("click", (ev) => {
      ev.preventDefault();
      if (!state.canRead) return;
      showViewer();
    });
  }
  setPane(start, false);
}

init();
