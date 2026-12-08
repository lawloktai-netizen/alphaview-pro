import {
  STRAT_TEMPLATES,
  addCalendarDays,
  bsGreeks,
  bsPrice,
  buildTemplateLegs,
  calendarDaysFromToday,
  expiryExtremes,
  findBreakevens,
  impliedVol,
  lectureIvpBand,
  lectureIvrBand,
  lognormalDensity,
  netCreditPerShare,
  pnlAt,
  popProbExpiry,
  solvePortfolioIv,
} from "./calc-math.js";

const $ = (id) => document.getElementById(id);

function val(id) {
  return $(id)?.value ?? "";
}

function num(id, fallback = NaN) {
  const v = parseFloat(val(id));
  return Number.isFinite(v) ? v : fallback;
}

function fmt(n, d = 2) {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("zh-HK", { minimumFractionDigits: d, maximumFractionDigits: d });
}

function fmtSigned(n, d = 0) {
  if (!Number.isFinite(n)) return "—";
  const s = Math.abs(n).toLocaleString("zh-HK", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (n > 0) return "+" + s;
  if (n < 0) return "−" + s;
  return s;
}

function fmtPct(x, d = 2) {
  if (!Number.isFinite(x)) return "—";
  return (x * 100).toFixed(d) + "%";
}

function clsFor(n) {
  if (!Number.isFinite(n) || n === 0) return "v";
  return n > 0 ? "v pos" : "v neg";
}

const STRAT_NOTES = {
  bull_put: "進階升勢／懶人收租會用。模板用 Δ 約 0.16 粗估賣出腿。可對照策略卡。",
  bear_call: "進階跌勢會用。模板用 Δ 約 0.2 粗估賣出腿。",
  iron_condor: "L10 結構是牛市看跌價差加熊市看漲價差。模板 Δ 約 0.16 並非已核實的官方鐵兀鷹參數。",
  iron_fly: "舊站有這張卡，L10 未見獨立章節。模板只是起點，參數未能核實。",
  short_strangle: "舊站有這張卡，L10 未見獨立章節。模板只是起點，參數未能核實。",
  long_call: "對照 L7 升勢波段說明。模板 Δ 約 0.5 為示例。",
  bull_call: "對照 L7。兩腿 Delta 為示例，不是官方唯一參數。",
  long_put: "對照 L6 跌勢波段說明。模板 Δ 約 0.5 為示例。",
  bear_put: "對照 L6。兩腿 Delta 為示例，不是官方唯一參數。",
  short_put: "對照 SOP 賣出認沽。年利率請用「期權計算機」。",
  covered_call: "對照抄底及吸貨 SOP：已持有正股後再賣出認購。",
  collar: "持有正股，再買 Put、賣 Call。模板 Delta 為示例。",
  custom: "自行加腿。正股腿的「行使價／成本」是成本價。",
};

let selectedS = 100;
let selectedDte = 45;
let dragging = false;
let syncingDates = false;
let bootstrapping = false;

function currentKey() {
  const h = (location.hash || "#pnl").replace("#", "");
  return ["pnl", "greeks"].includes(h) ? h : "pnl";
}

function showTab(key) {
  const k = ["pnl", "greeks"].includes(key) ? key : "pnl";
  document.querySelectorAll(".tool-tabs [data-tab]").forEach((a) => {
    a.setAttribute("aria-current", a.dataset.tab === k ? "true" : "false");
  });
  document.querySelectorAll(".tool-panel").forEach((p) => {
    p.classList.toggle("is-on", p.dataset.panel === k);
  });
}

function bindTabs() {
  document.body.classList.add("has-js");
  document.querySelectorAll(".tool-tabs [data-tab]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const k = a.dataset.tab;
      showTab(k);
      history.replaceState(null, "", "#" + k);
    });
  });
  showTab(currentKey());
  window.addEventListener("hashchange", () => showTab(currentKey()));
}

function setDateFromDte(dateId, dteId) {
  const dte = num(dteId, NaN);
  if (!Number.isFinite(dte)) return;
  syncingDates = true;
  $(dateId).value = addCalendarDays(Math.round(dte));
  syncingDates = false;
}

function setDteFromDate(dateId, dteId, alsoSelected = false) {
  if (syncingDates) return;
  const d = calendarDaysFromToday(val(dateId));
  if (d === null) return;
  syncingDates = true;
  $(dteId).value = String(d);
  if (alsoSelected) {
    selectedDte = Math.max(0, d);
    syncSliders();
  }
  syncingDates = false;
}

function readLegs() {
  const rows = [...document.querySelectorAll("#leg-body tr")];
  return rows.map((tr) => ({
    side: Number(tr.querySelector(".leg-side").value),
    type: tr.querySelector(".leg-type").value,
    strike: parseFloat(tr.querySelector(".leg-k").value),
    prem: parseFloat(tr.querySelector(".leg-p").value) || 0,
  })).filter((l) => l.type === "S" || (l.strike > 0));
}

function renderLegs(legs) {
  const body = $("leg-body");
  body.innerHTML = "";
  legs.forEach((leg, i) => {
    const tr = document.createElement("tr");
    const premDisabled = leg.type === "S" ? "disabled" : "";
    tr.innerHTML = `
      <td>
        <select class="leg-side" aria-label="第 ${i + 1} 條方向">
          <option value="1"${leg.side === 1 ? " selected" : ""}>買入</option>
          <option value="-1"${leg.side === -1 ? " selected" : ""}>賣出</option>
        </select>
      </td>
      <td>
        <select class="leg-type" aria-label="第 ${i + 1} 條種類">
          <option value="C"${leg.type === "C" ? " selected" : ""}>認購</option>
          <option value="P"${leg.type === "P" ? " selected" : ""}>認沽</option>
          <option value="S"${leg.type === "S" ? " selected" : ""}>正股</option>
        </select>
      </td>
      <td><input class="leg-k" type="number" inputmode="decimal" step="any" value="${leg.strike ?? ""}" aria-label="第 ${i + 1} 條行使價"></td>
      <td><input class="leg-p" type="number" inputmode="decimal" step="any" value="${leg.type === "S" ? "" : (Number.isFinite(leg.prem) ? leg.prem : "")}" ${premDisabled} aria-label="第 ${i + 1} 條期權金"></td>
      <td><button type="button" class="leg-del" aria-label="刪除第 ${i + 1} 條">×</button></td>`;
    body.appendChild(tr);
  });
}

function fillPremia(legs, S, T, sig, r) {
  return legs.map((leg) => {
    if (leg.type === "S") return { ...leg, prem: 0 };
    const px = bsPrice(leg.type, S, leg.strike, Math.max(T, 0), sig, r);
    return { ...leg, prem: Number.isFinite(px) ? Math.round(px * 100) / 100 : 0 };
  });
}

function applyTemplate({ fillIv = true } = {}) {
  const key = val("pnl-strat");
  const S = num("pnl-s", 100);
  const dte = Math.max(0, num("pnl-dte", 45));
  const T = dte / 365;
  const sig = Math.max(0.001, num("pnl-iv", 30) / 100);
  const r = num("pnl-r", 4) / 100;
  const width = num("pnl-width", 5);
  $("pnl-strat-note").textContent = STRAT_NOTES[key] || "";
  if (key === "custom") {
    if (!readLegs().length) {
      renderLegs([{ type: "P", side: -1, strike: Math.round(S), prem: 0 }]);
    }
    if (fillIv) renderLegs(fillPremia(readLegs(), S, T, sig, r));
    return;
  }
  let legs = buildTemplateLegs(key, { S, T: Math.max(T, 1 / 365), sig, r, width });
  if (fillIv) legs = fillPremia(legs, S, Math.max(T, 0), sig, r);
  renderLegs(legs);
  if (!bootstrapping) {
    selectedS = S;
    selectedDte = dte;
  }
}

function ctx() {
  const legs = readLegs();
  const S0 = num("pnl-s", NaN);
  const dte0 = Math.max(0, num("pnl-dte", 0));
  const sig = Math.max(0.001, num("pnl-iv", 30) / 100);
  const r = num("pnl-r", 4) / 100;
  const qty = Math.max(1, num("pnl-qty", 1));
  const mult = Math.max(1, num("pnl-mult", 100));
  const fee = num("pnl-fee", 0) || 0;
  return { legs, S0, dte0, T0: dte0 / 365, sig, r, qty, mult, fee, opts: { sig, r, qty, mult, fee } };
}

function priceWindow(legs, S0) {
  const strikes = legs.filter((l) => l.type !== "S" && l.strike > 0).map((l) => l.strike);
  const mid = S0 > 0 ? S0 : (strikes.length ? strikes.reduce((a, b) => a + b, 0) / strikes.length : 100);
  let lo = mid * 0.7;
  let hi = mid * 1.3;
  for (const k of strikes) {
    lo = Math.min(lo, k * 0.82);
    hi = Math.max(hi, k * 1.18);
  }
  if (!(hi > lo)) {
    lo = mid * 0.5;
    hi = mid * 1.5;
  }
  return { lo, hi };
}

function syncSliders() {
  const { lo, hi } = priceWindow(readLegs(), num("pnl-s", 100));
  const sEl = $("pnl-s-slider");
  const tEl = $("pnl-t-slider");
  const cap = Math.max(0, num("pnl-dte", 45), selectedDte);
  sEl.min = String(Math.round(lo * 10) / 10);
  sEl.max = String(Math.round(hi * 10) / 10);
  sEl.step = hi - lo > 80 ? "1" : "0.1";
  selectedS = Math.min(hi, Math.max(lo, selectedS));
  sEl.value = String(selectedS);
  $("pnl-s-out").textContent = fmt(selectedS, selectedS >= 1000 ? 0 : 2);
  tEl.min = "0";
  tEl.max = String(Math.max(1, cap));
  selectedDte = Math.min(cap, Math.max(0, selectedDte));
  tEl.value = String(selectedDte);
  $("pnl-t-out").textContent = String(Math.round(selectedDte));
}

function renderKpis(items, mount) {
  mount.innerHTML = items.map((it) => `
    <div class="kpi">
      <span class="k">${it.k}</span>
      <span class="${it.cls || "v"}">${it.v}</span>
      ${it.s ? `<span class="s">${it.s}</span>` : ""}
    </div>`).join("");
}

function updatePnl() {
  const c = ctx();
  const note = $("pnl-earn-note");
  const earn = val("pnl-earn");
  const exp = val("pnl-exp");
  if (earn && exp && earn <= exp) {
    note.hidden = false;
    note.textContent = "財報日在到期日或之前。SOP／講義賣方策略宜避開財報；這只是提醒，不是離場指示。";
  } else {
    note.hidden = true;
    note.textContent = "";
  }

  if (!c.legs.length || !c.legs.every((l) => l.type === "S" || l.strike > 0) || !(c.S0 > 0)) {
    $("chart-readout").textContent = "請先填現價，並為各腿輸入行使價。";
    renderKpis([], $("pnl-kpis"));
    return;
  }

  syncSliders();
  const { lo, hi } = priceWindow(c.legs, c.S0);
  const Tnow = selectedDte / 365;
  const expNow = pnlAt(c.legs, selectedS, 0, c.opts);
  const nowNow = pnlAt(c.legs, selectedS, Tnow, c.opts);
  const credit = netCreditPerShare(c.legs);
  const creditTotal = credit * c.mult * c.qty - c.fee;
  const ex = expiryExtremes(c.legs, lo, hi, c.opts);
  const bes = findBreakevens(c.legs, lo, hi, c.opts);
  const pop = popProbExpiry(c.legs, { S0: c.S0, T: c.T0, sig: c.sig, r: c.r, qty: c.qty, mult: c.mult, fee: c.fee });

  let maxText = fmtSigned(ex.max, 0);
  let minText = fmtSigned(ex.min, 0);
  let maxSub = "到期掃描區間內";
  let minSub = "到期掃描區間內";
  if (ex.upGain) {
    maxText = "理論上不設限";
    maxSub = "標的再升，盈利可繼續增加";
  }
  if (ex.upLoss) {
    minText = "理論上不設限";
    minSub = "標的再升，虧損可繼續擴大";
  }

  renderKpis([
    { k: "所選價到期損益", v: fmtSigned(expNow, 0), cls: clsFor(expNow), s: "現價 " + fmt(selectedS, 2) },
    { k: "所選價現時估算", v: fmtSigned(nowNow, 0), cls: clsFor(nowNow), s: "剩餘 " + Math.round(selectedDte) + " 日，模型估算" },
    { k: "淨權利金／股", v: fmtSigned(credit, 2), cls: clsFor(credit), s: "整筆約 " + fmtSigned(creditTotal, 0) },
    { k: "打和價（到期）", v: bes.length ? bes.map((x) => fmt(x, 2)).join("、") : "掃描區間內未見", s: "最多列出四個" },
    { k: "最大盈利（到期）", v: maxText, s: maxSub },
    { k: "最大虧損（到期）", v: minText, s: minSub },
    { k: "到期獲利機率", v: pop == null ? "—" : fmtPct(pop, 1), s: "對數常態模型估算，不是勝率保證" },
  ], $("pnl-kpis"));

  $("chart-readout").innerHTML = `現價 <strong>${fmt(selectedS, 2)}</strong>　剩餘 <strong>${Math.round(selectedDte)}</strong> 日　到期損益 <strong>${fmtSigned(expNow, 0)}</strong>　現時估算 <strong>${fmtSigned(nowNow, 0)}</strong>`;
  drawChart(c, lo, hi, bes, expNow, nowNow);
}

function drawChart(c, lo, hi, bes) {
  const L = 36;
  const T = 10;
  const R = 12;
  const B = 26;
  const W = 360;
  const H = 200;
  const iw = W - L - R;
  const ih = H - T - B;
  const xOf = (S) => L + ((S - lo) / (hi - lo)) * iw;
  const N = 160;
  const expPts = [];
  const nowPts = [];
  const dens = [];
  const Tnow = selectedDte / 365;
  let ymin = 0;
  let ymax = 0;
  for (let i = 0; i <= N; i += 1) {
    const S = lo + ((hi - lo) * i) / N;
    const ve = pnlAt(c.legs, S, 0, c.opts);
    const vn = pnlAt(c.legs, S, Tnow, c.opts);
    expPts.push([S, ve]);
    nowPts.push([S, vn]);
    ymin = Math.min(ymin, ve, vn);
    ymax = Math.max(ymax, ve, vn);
    if (c.T0 > 0) dens.push([S, lognormalDensity(S, c.S0, c.T0, c.sig, c.r)]);
  }
  const pad = Math.max(20, (ymax - ymin) * 0.12, Math.abs(ymin) * 0.08, Math.abs(ymax) * 0.08);
  ymin -= pad;
  ymax += pad;
  const yOf = (v) => T + ((ymax - v) / (ymax - ymin)) * ih;
  const line = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${xOf(p[0]).toFixed(2)} ${yOf(p[1]).toFixed(2)}`).join(" ");

  $("exp-line").setAttribute("d", line(expPts));
  $("now-line").setAttribute("d", Tnow > 0 ? line(nowPts) : "");
  $("zero-line").setAttribute("d", `M${L} ${yOf(0).toFixed(2)} H${W - R}`);

  if (dens.length) {
    const dmax = Math.max(...dens.map((d) => d[1]), 1e-12);
    const hill = dens.map((d) => {
      const h = (d[1] / dmax) * ih * 0.28;
      return [xOf(d[0]), yOf(0) - h];
    });
    const dStr = `M${hill[0][0].toFixed(2)} ${yOf(0).toFixed(2)} ` +
      hill.map((p) => `L${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(" ") +
      ` L${hill[hill.length - 1][0].toFixed(2)} ${yOf(0).toFixed(2)} Z`;
    $("dens-fill").setAttribute("d", dStr);
  } else {
    $("dens-fill").setAttribute("d", "");
  }

  const sx = xOf(Math.min(hi, Math.max(lo, selectedS)));
  $("sel-x").setAttribute("x1", sx.toFixed(2));
  $("sel-x").setAttribute("x2", sx.toFixed(2));
  $("sel-x").setAttribute("y1", String(T));
  $("sel-x").setAttribute("y2", String(T + ih));
  $("sel-exp").setAttribute("cx", sx.toFixed(2));
  $("sel-exp").setAttribute("cy", yOf(pnlAt(c.legs, selectedS, 0, c.opts)).toFixed(2));
  $("sel-now").setAttribute("cx", sx.toFixed(2));
  $("sel-now").setAttribute("cy", yOf(pnlAt(c.legs, selectedS, Tnow, c.opts)).toFixed(2));
  $("sel-now").style.display = Tnow > 0 ? "" : "none";

  const beG = $("be-marks");
  beG.innerHTML = "";
  bes.forEach((be) => {
    const x = xOf(be);
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("class", "chart-be");
    t.setAttribute("x", x.toFixed(2));
    t.setAttribute("y", String(T + ih + 11));
    t.setAttribute("text-anchor", "middle");
    t.textContent = "BE " + fmt(be, be >= 100 ? 0 : 2);
    beG.appendChild(t);
  });

  const ax = $("axis-labels");
  ax.innerHTML = "";
  const ticks = [lo, (lo + hi) / 2, hi];
  ticks.forEach((S, i) => {
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("x", xOf(S).toFixed(2));
    t.setAttribute("y", String(H - 4));
    t.setAttribute("text-anchor", i === 0 ? "start" : i === 2 ? "end" : "middle");
    t.textContent = fmt(S, S >= 1000 ? 0 : 1);
    ax.appendChild(t);
  });
  [ymin + pad * 0.2, 0, ymax - pad * 0.2].forEach((v) => {
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("x", String(L - 4));
    t.setAttribute("y", (yOf(v) + 3).toFixed(2));
    t.setAttribute("text-anchor", "end");
    t.textContent = fmtSigned(v, 0);
    ax.appendChild(t);
  });
}

function bindChartDrag() {
  const box = $("pnl-chart-box");
  const svg = $("pnl-chart");
  const pointTo = (ev) => {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    return pt.matrixTransform(ctm.inverse());
  };
  const apply = (ev) => {
    const p = pointTo(ev);
    if (!p) return;
    const L = 36;
    const T = 10;
    const R = 12;
    const B = 26;
    const iw = 360 - L - R;
    const ih = 200 - T - B;
    const { lo, hi } = priceWindow(readLegs(), num("pnl-s", 100));
    const cap = Math.max(0, num("pnl-dte", 45));
    const xr = Math.min(1, Math.max(0, (p.x - L) / iw));
    const yr = Math.min(1, Math.max(0, (p.y - T) / ih));
    selectedS = lo + xr * (hi - lo);
    selectedDte = cap * (1 - yr);
    updatePnl();
  };
  box.addEventListener("pointerdown", (ev) => {
    dragging = true;
    box.setPointerCapture(ev.pointerId);
    apply(ev);
    ev.preventDefault();
  });
  box.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    apply(ev);
  });
  const stop = () => { dragging = false; };
  box.addEventListener("pointerup", stop);
  box.addEventListener("pointercancel", stop);
}

function updateGreeks() {
  const type = val("gk-type") || "P";
  const S = num("gk-s", NaN);
  const K = num("gk-k", NaN);
  const dte = num("gk-dte", NaN);
  const T = dte / 365;
  const r = num("gk-r", 4) / 100;
  const q = (Number.isFinite(num("gk-q", 0)) ? num("gk-q", 0) : 0) / 100;
  let sig = num("gk-iv", NaN) / 100;
  const prem = num("gk-prem", NaN);
  const notes = [];
  let ivFromPrem = null;
  if (prem > 0 && S > 0 && K > 0 && T > 0) {
    ivFromPrem = impliedVol({ type, price: prem, S, K, T, r, q });
    if (ivFromPrem == null) notes.push("輸入的期權金低於近似內在價值，未能反推 IV。");
  }
  if (!(sig > 0) && ivFromPrem) sig = ivFromPrem;
  const g = (S > 0 && K > 0 && sig > 0 && Number.isFinite(dte) && dte >= 0)
    ? bsGreeks({ type, S, K, T: Math.max(T, 0), r, q, sig })
    : null;
  const items = [];
  if (g) {
    items.push({ k: "理論價", v: fmt(g.price, 4), s: "Black-Scholes，IV " + fmtPct(sig, 2) });
    if (prem > 0) {
      const diff = prem - g.price;
      items.push({ k: "市價 − 理論價", v: fmtSigned(diff, 4), s: "只供對照，不是貴平評級" });
    }
    items.push({ k: "Delta", v: fmt(g.delta, 4) });
    items.push({ k: "Gamma", v: fmt(g.gamma, 6) });
    items.push({ k: "Theta（每日）", v: fmt(g.theta, 4), s: "模型把年 Theta 除以 365" });
    items.push({ k: "Vega（IV 1%）", v: fmt(g.vega, 4) });
    items.push({ k: "Rho（利率 1%）", v: fmt(g.rho, 4) });
  } else {
    notes.push("請輸入現價、行使價、剩餘天數，以及波幅或可反推的期權金。");
  }
  if (ivFromPrem) {
    items.push({ k: "由期權金反推 IV", v: fmtPct(ivFromPrem, 2), s: "二分搜尋，不是交易所公布值" });
  }
  const ivp = lectureIvpBand(num("gk-ivp", NaN));
  const ivr = lectureIvrBand(num("gk-ivr", NaN));
  if (ivp) items.push({ k: "IVP 講義對照", v: ivp.band, s: ivp.note });
  if (ivr) items.push({ k: "IVR 講義對照", v: ivr.band, s: ivr.note });
  renderKpis(items, $("gk-kpis"));
  $("gk-note").textContent = notes.join(" ");
}

function refresh() {
  updatePnl();
  updateGreeks();
}

function onPnlField() {
  const key = val("pnl-strat");
  if (key !== "custom" && ["pnl-s", "pnl-iv", "pnl-r", "pnl-dte", "pnl-width"].includes(document.activeElement?.id || this?.id)) {
    // handled by explicit listeners
  }
  updatePnl();
}

function bind() {
  bindTabs();
  setDateFromDte("pnl-exp", "pnl-dte");
  bootstrapping = true;
  applyTemplate({ fillIv: true });
  selectedS = num("pnl-s", 100);
  selectedDte = Math.max(0, num("pnl-dte", 45));
  bootstrapping = false;

  $("pnl-strat").addEventListener("change", () => {
    applyTemplate({ fillIv: true });
    selectedS = num("pnl-s", 100);
    selectedDte = Math.max(0, num("pnl-dte", 45));
    updatePnl();
  });
  ["pnl-s", "pnl-iv", "pnl-r", "pnl-width"].forEach((id) => {
    $(id).addEventListener("input", () => {
      if (val("pnl-strat") !== "custom") applyTemplate({ fillIv: true });
      if (id === "pnl-s") selectedS = num("pnl-s", selectedS);
      updatePnl();
    });
  });
  $("pnl-dte").addEventListener("input", () => {
    setDateFromDte("pnl-exp", "pnl-dte");
    selectedDte = Math.max(0, num("pnl-dte", 0));
    if (val("pnl-strat") !== "custom") applyTemplate({ fillIv: true });
    updatePnl();
  });
  $("pnl-exp").addEventListener("change", () => {
    setDteFromDate("pnl-exp", "pnl-dte", true);
    if (val("pnl-strat") !== "custom") applyTemplate({ fillIv: true });
    updatePnl();
  });
  ["pnl-qty", "pnl-mult", "pnl-fee", "pnl-earn"].forEach((id) => {
    $(id).addEventListener("input", updatePnl);
    $(id).addEventListener("change", updatePnl);
  });
  document.querySelectorAll("[data-width]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("pnl-width").value = btn.dataset.width;
      if (val("pnl-strat") !== "custom") applyTemplate({ fillIv: true });
      updatePnl();
    });
  });
  $("pnl-fill-iv").addEventListener("click", () => {
    const c = ctx();
    renderLegs(fillPremia(c.legs, c.S0, c.T0, c.sig, c.r));
    updatePnl();
  });
  $("pnl-solve-iv").addEventListener("click", () => {
    const c = ctx();
    const iv = solvePortfolioIv(c.legs, c.S0, c.T0, c.r, netCreditPerShare(c.legs));
    if (iv == null) {
      $("chart-readout").textContent = "未能由目前權利金解出單一組合 IV。可先檢查各腿期權金是否已填。";
      return;
    }
    $("pnl-iv").value = String(Math.round(iv * 10000) / 100);
    updatePnl();
  });
  $("pnl-add-leg").addEventListener("click", () => {
    const legs = readLegs();
    const S = num("pnl-s", 100);
    legs.push({ type: "P", side: -1, strike: Math.round(S), prem: 0 });
    $("pnl-strat").value = "custom";
    $("pnl-strat-note").textContent = STRAT_NOTES.custom;
    renderLegs(legs);
    updatePnl();
  });
  $("leg-body").addEventListener("input", updatePnl);
  $("leg-body").addEventListener("change", (e) => {
    if (e.target.classList.contains("leg-type")) {
      const tr = e.target.closest("tr");
      const p = tr?.querySelector(".leg-p");
      if (p) p.disabled = e.target.value === "S";
    }
    updatePnl();
  });
  $("leg-body").addEventListener("click", (e) => {
    const btn = e.target.closest(".leg-del");
    if (!btn) return;
    const tr = btn.closest("tr");
    tr?.remove();
    $("pnl-strat").value = "custom";
    $("pnl-strat-note").textContent = STRAT_NOTES.custom;
    updatePnl();
  });
  $("pnl-s-slider").addEventListener("input", () => {
    selectedS = parseFloat($("pnl-s-slider").value);
    updatePnl();
  });
  $("pnl-t-slider").addEventListener("input", () => {
    selectedDte = parseFloat($("pnl-t-slider").value);
    updatePnl();
  });
  bindChartDrag();

  ["gk-type", "gk-s", "gk-k", "gk-dte", "gk-iv", "gk-prem", "gk-r", "gk-q", "gk-ivp", "gk-ivr"].forEach((id) => {
    $(id).addEventListener("input", updateGreeks);
    $(id).addEventListener("change", updateGreeks);
  });

  refresh();
}

bind();
