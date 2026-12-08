import { solvePutStrike } from "./wheel-math.js";
import { LEVERED_ETFS, stressRows, wheelCycle } from "./wheel-math.js";

const $ = (id) => document.getElementById(id);
const num = (id, fb = NaN) => {
  const v = parseFloat($(id)?.value);
  return Number.isFinite(v) ? v : fb;
};
const fmt = (n, d = 2) => {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("zh-HK", { minimumFractionDigits: d, maximumFractionDigits: d });
};
const fmtMoney = (n, d = 0) => {
  if (!Number.isFinite(n)) return "—";
  const s = Math.abs(n).toLocaleString("zh-HK", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (n > 0) return "+$" + s;
  if (n < 0) return "−$" + s;
  return "$" + s;
};
const fmtPct = (x, d = 1) => Number.isFinite(x) ? (x * 100).toFixed(d) + "%" : "—";

let putDte = 30;
let callDte = 30;
let putDelta = 0.2;
let ccMode = "s";

function kpis(items, mount) {
  mount.innerHTML = items.map((it) => `
    <div class="kpi">
      <span class="k">${it.k}</span>
      <span class="v">${it.v}</span>
      ${it.s ? `<span class="s">${it.s}</span>` : ""}
    </div>`).join("");
}

function setChip(group, attr, value) {
  group.querySelectorAll(".chip").forEach((c) => {
    const on = c.getAttribute(attr) === String(value);
    c.classList.toggle("on", on);
    c.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function applyCcStrike(S, cost, putK) {
  if (!(S > 0)) return;
  let k = S;
  if (ccMode === "s5") k = S * 1.05;
  else if (ccMode === "cost") k = cost > 0 ? cost : S;
  else if (ccMode === "k") k = putK > 0 ? putK : S;
  $("K2").value = String(Math.round(k * 100) / 100);
}

function maybeSolvePut() {
  const S = num("S");
  const iv = num("IV") / 100;
  const r = num("R", 4) / 100;
  if (!(S > 0) || !(iv > 0) || !(putDte > 0)) return;
  const k = solvePutStrike(S, putDte / 365, iv, r, putDelta);
  if (k > 0) $("K1").value = String(Math.round(k * 100) / 100);
}

function render() {
  const sym = ($("sym").value || "").trim().toUpperCase();
  $("sym").value = sym;
  const levered = LEVERED_ETFS.has(sym);
  $("levered-note").hidden = !levered;

  const S = num("S");
  const ivPct = num("IV");
  const rPct = num("R", 4);
  const N = Math.max(1, Math.round(num("N", 1)));
  const putK = num("K1");
  const callK = num("K2");
  const putBid = num("PB");
  const callBid = num("CB");

  if (!(S > 0) || !(ivPct > 0) || !(putK > 0) || !(putDte > 0)) {
    kpis([], $("k1"));
    kpis([], $("k2"));
    $("ccWarn").innerHTML = "";
    $("cycleNote").textContent = "請先填現價、隱含波幅，以及賣出認沽的行使價。預設數字是示例，不是即時報價。";
    $("payoff").innerHTML = "";
    $("wheelSvg").innerHTML = "";
    $("scen").innerHTML = "";
    return;
  }

  const iv = ivPct / 100;
  const r = (Number.isFinite(rPct) ? rPct : 4) / 100;
  const w = wheelCycle({
    S, iv, r, contracts: N, multiplier: 100,
    putK, putDte, putBid: putBid > 0 ? putBid : undefined,
    callK: callK > 0 ? callK : undefined,
    callDte: callK > 0 ? callDte : undefined,
    callBid: callBid > 0 ? callBid : undefined,
  });
  if (!w.ok) return;

  kpis([
    { k: "每張收租", v: "$" + fmt(w.bidUsed * 100, 2), s: w.usedTheo ? "理論價（未填真實 Bid）" : "用你填的 Put Bid" },
    { k: "總收租", v: "$" + fmt(w.totalPrem, 2), s: N + " 張 × 100 股" },
    { k: "接貨本金", v: "$" + fmt(w.capital, 0), s: "行使價 × 張數 × 100（SOP 表）" },
    { k: "淨現金", v: "$" + fmt(w.cashNet, 0), s: "本金 − 已收租金" },
    { k: "打和價", v: "$" + fmt(w.breakeven, 4), s: "行使價 − 每股期權金" },
    { k: "SOP 單筆回報", v: fmtPct(w.once, 2), s: "每股期權金 ÷ 行使價" },
    { k: "SOP 簡單年化", v: fmtPct(w.sopAnnual, 1), s: "單筆 ÷ 天數 × 365" },
    { k: "按淨現金年化", v: fmtPct(w.annOnNet, 1), s: "舊站風火輪用這個，不是 SOP 表公式" },
    { k: "接貨機率（模型）", v: fmtPct(w.assignP, 1), s: "風險中性估算 P(到期價＜行使價)，不是勝率保證" },
    { k: "行使價距現價", v: fmtPct(w.dist, 1) },
    { k: "理論 Put 價", v: "$" + fmt(w.theoPut, 4), s: "Black-Scholes，只供對照" },
  ], $("k1"));

  if (w.call) {
    kpis([
      { k: "接貨成本／股", v: "$" + fmt(w.cost, 4), s: "行使價 − 已收 Put 金" },
      { k: "CC 每張收租", v: "$" + fmt(w.call.bidUsed * 100, 2), s: w.call.usedTheo ? "理論價（未填真實 Bid）" : "用你填的 Call Bid" },
      { k: "CC 總收租", v: "$" + fmt(w.call.totalPrem, 2) },
      { k: "走貨實收／股", v: "$" + fmt(w.call.exitPerShare, 4), s: "行使價＋每股 Call 金" },
      { k: "走貨機率（模型）", v: fmtPct(w.call.exerciseP, 1), s: "風險中性估算 P(到期價＞Call 行使價)" },
      { k: "整輪淨利（條件式）", v: fmtMoney(w.call.cyclePL, 0), s: "假設已被接貨，並在 Call 行使價被走貨" },
      { k: "整輪回報（對淨現金）", v: fmtPct(w.call.cycleRet, 1) },
      { k: "整輪年化（條件式）", v: fmtPct(w.call.cycleAnn, 1), s: "把整輪回報按 " + w.call.days + " 日放大，不能保證重複達到" },
    ], $("k2"));
    let warn = "";
    if (callK < S * 0.995) {
      warn = "Call 行使價低於現價：模型上較易被提早或到期走貨。這只是結構提醒，不是離場指示。";
    } else if (w.cost > S) {
      warn = "接貨成本高於目前現價。若要在成本附近走貨，需現價回升，或接受按你選定的行使價離開。這不是買賣評級。";
    }
    $("ccWarn").textContent = warn;
    $("cycleNote").textContent = "整輪淨利／年化是條件式情境：先被接貨，再在 Call 行使價走貨。若認沽到期歸零，就只留下第一圈租金，不會接貨。最壞情況見下面壓力測試。這是數學說明，不是「值得做／唔抵博」評級。";
  } else {
    kpis([], $("k2"));
    $("ccWarn").textContent = "";
    $("cycleNote").textContent = "請填備兌認購行使價，才計算第二圈。";
  }

  drawPayoff(S, putK, w.bidUsed, N);
  drawWheel({
    sym: sym || "示例",
    S, K1: putK, pb: w.bidUsed, K2: callK,
    prem1: w.totalPrem, prem2: w.call ? w.call.totalPrem : 0,
    cyclePL: w.call ? w.call.cyclePL : null,
    cycleAnn: w.call ? w.call.cycleAnn : null,
    assignP: w.assignP,
    N,
  });
  drawScen(S, w.cost);
}

function drawPayoff(S, K1, pb, N) {
  const W = 360, H = 160, L = 40, R = 12, T = 18, B = 24;
  const lo = Math.max(0.5, S * 0.55), hi = S * 1.35;
  const iw = W - L - R, ih = H - T - B;
  let ymax = 0, ymin = 0;
  const pts = [];
  for (let i = 0; i <= 80; i += 1) {
    const p = lo + (hi - lo) * i / 80;
    const pl = (p < K1 ? (p - K1) * 100 * N : 0) + pb * 100 * N;
    pts.push([p, pl]);
    ymax = Math.max(ymax, pl);
    ymin = Math.min(ymin, pl);
  }
  const pad = Math.max(40, (ymax - ymin) * 0.12);
  ymax += pad; ymin -= pad;
  const X = (p) => L + (p - lo) / (hi - lo) * iw;
  const Y = (v) => T + (ymax - v) / (ymax - ymin) * ih;
  const d = pts.map((q, i) => (i ? "L" : "M") + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1)).join(" ");
  const be = K1 - pb;
  $("payoff").innerHTML = `
    <path d="M${L} ${Y(0).toFixed(1)} H${W - R}" fill="none" stroke="currentColor" stroke-width="1" class="chart-zero"/>
    <line x1="${X(S).toFixed(1)}" y1="${T}" x2="${X(S).toFixed(1)}" y2="${T + ih}" class="chart-spot"/>
    <line x1="${X(be).toFixed(1)}" y1="${T}" x2="${X(be).toFixed(1)}" y2="${T + ih}" class="chart-be-line"/>
    <path d="${d}" fill="none" class="chart-exp"/>
    <text x="${X(S).toFixed(1)}" y="${T - 4}" text-anchor="middle" class="chart-axis">現價 ${fmt(S, S >= 100 ? 1 : 2)}</text>
    <text x="${X(be).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="chart-be">打和 ${fmt(be, 2)}</text>
    <text x="${L}" y="${H - 6}" class="chart-axis">$${fmt(lo, 0)}</text>
    <text x="${W - R}" y="${H - 6}" text-anchor="end" class="chart-axis">$${fmt(hi, 0)}</text>
    <text x="${L + 2}" y="${T + 10}" class="chart-axis">到期損益（${N} 張賣出認沽）</text>`;
}

function drawWheel(d) {
  const W = 360, H = 300, cx = 180, cy = 138, rad = 88;
  const nodes = [
    { a: -90, t: "① 賣出認沽", v: "收 $" + fmt(d.pb * 100, 0) },
    { a: 0, t: "② 接貨", v: "成本 $" + fmt(d.K1 - d.pb, 2) },
    { a: 90, t: "③ 賣出認購", v: d.prem2 ? ("收 $" + fmt(d.prem2 / Math.max(1, d.N), 0)) : "—" },
    { a: 180, t: "④ 走貨", v: d.K2 > 0 ? ("$" + fmt(d.K2, 2)) : "—" },
  ];
  const P = (a) => ({ x: cx + rad * Math.cos(a * Math.PI / 180), y: cy + rad * Math.sin(a * Math.PI / 180) });
  let s = `<defs><marker id="ar" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#b9b09f"/></marker></defs>`;
  for (let i = 0; i < 4; i += 1) {
    const a1 = nodes[i].a + 22;
    const a2 = nodes[(i + 1) % 4].a - 22 + (i === 3 ? 360 : 0);
    const p1 = P(a1), p2 = P(a2);
    s += `<path d="M${p1.x.toFixed(1)},${p1.y.toFixed(1)} A${rad},${rad} 0 0 1 ${p2.x.toFixed(1)},${p2.y.toFixed(1)}" fill="none" stroke="#b9b09f" stroke-width="1.6" stroke-dasharray="4 4" marker-end="url(#ar)"/>`;
  }
  nodes.forEach((n) => {
    const p = P(n.a);
    s += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="28" fill="#fffcf7" stroke="#21568a" stroke-width="1.6"/>
      <text x="${p.x.toFixed(1)}" y="${(p.y - 4).toFixed(1)}" text-anchor="middle" class="wheel-node">${n.t}</text>
      <text x="${p.x.toFixed(1)}" y="${(p.y + 10).toFixed(1)}" text-anchor="middle" class="wheel-val">${n.v}</text>`;
  });
  const mid = Number.isFinite(d.cyclePL)
    ? `${d.cyclePL >= 0 ? "+" : "−"}$${fmt(Math.abs(d.cyclePL), 0)}`
    : "—";
  const ann = Number.isFinite(d.cycleAnn) ? fmtPct(d.cycleAnn, 0) + " 條件式年化" : "先填第二圈";
  s += `<text x="${cx}" y="${cy - 6}" text-anchor="middle" class="chart-axis">一整圈（條件式淨利）</text>
    <text x="${cx}" y="${cy + 14}" text-anchor="middle" class="wheel-mid">${mid}</text>
    <text x="${cx}" y="${cy + 32}" text-anchor="middle" class="chart-axis">${ann}</text>
    <text x="${cx}" y="${H - 14}" text-anchor="middle" class="chart-axis">${d.sym} · 接貨機率（模型） ${fmtPct(d.assignP, 0)}</text>`;
  $("wheelSvg").innerHTML = s;
}

function drawScen(S, cost) {
  const rows = stressRows(S, cost);
  let h = `<div class="sr head"><span>到期價</span><span>接貨成本</span><span>帳面／股</span><span>返打和</span></div>`;
  rows.forEach((row) => {
    const lab = ((row.fraction - 1) * 100).toFixed(0) + "%";
    const cls = row.pnl < 0 ? "neg" : "pos";
    h += `<div class="sr"><span>$${fmt(row.price, 2)} <i>${lab}</i></span><span>$${fmt(cost, 2)}</span><span class="${cls}">${fmtMoney(row.pnl, 2)}</span><span>${row.recover > 0 ? "+" : ""}${(row.recover * 100).toFixed(0)}%</span></div>`;
  });
  $("scen").innerHTML = h;
}

function bind() {
  $("dte1Chips").querySelectorAll(".chip").forEach((c) => {
    c.addEventListener("click", () => {
      putDte = parseInt(c.dataset.dte, 10);
      setChip($("dte1Chips"), "data-dte", putDte);
      maybeSolvePut();
      render();
    });
  });
  $("dte2Chips").querySelectorAll(".chip").forEach((c) => {
    c.addEventListener("click", () => {
      callDte = parseInt(c.dataset.dte, 10);
      setChip($("dte2Chips"), "data-dte", callDte);
      render();
    });
  });
  $("dChips").querySelectorAll(".chip").forEach((c) => {
    c.addEventListener("click", () => {
      putDelta = parseFloat(c.dataset.delta);
      setChip($("dChips"), "data-delta", putDelta);
      maybeSolvePut();
      const S = num("S");
      if (S > 0) applyCcStrike(S, num("K1") - (num("PB") > 0 ? num("PB") : 0), num("K1"));
      render();
    });
  });
  $("ccChips").querySelectorAll(".chip").forEach((c) => {
    c.addEventListener("click", () => {
      ccMode = c.dataset.cc;
      setChip($("ccChips"), "data-cc", ccMode);
      const w = wheelCycle({
        S: num("S"), iv: num("IV") / 100, r: num("R", 4) / 100,
        putK: num("K1"), putDte, putBid: num("PB") > 0 ? num("PB") : undefined,
        callK: 1, callDte: 1,
      });
      applyCcStrike(num("S"), w.ok ? w.cost : num("K1"), num("K1"));
      render();
    });
  });
  $("example").addEventListener("click", () => {
    $("sym").value = "示例";
    $("S").value = "100";
    $("IV").value = "30";
    $("R").value = "4";
    $("N").value = "1";
    putDte = 30; callDte = 30; putDelta = 0.2; ccMode = "s";
    setChip($("dte1Chips"), "data-dte", 30);
    setChip($("dte2Chips"), "data-dte", 30);
    setChip($("dChips"), "data-delta", 0.2);
    setChip($("ccChips"), "data-cc", "s");
    $("PB").value = "";
    $("CB").value = "";
    maybeSolvePut();
    const tmp = wheelCycle({
      S: 100, iv: 0.3, r: 0.04, putK: num("K1"), putDte: 30, callK: 1, callDte: 1,
    });
    applyCcStrike(100, tmp.ok ? tmp.cost : num("K1"), num("K1"));
    render();
  });
  $("reset").addEventListener("click", () => {
    ["sym", "S", "IV", "K1", "K2", "PB", "CB"].forEach((id) => { $(id).value = ""; });
    $("R").value = "4";
    $("N").value = "1";
    putDte = 30; callDte = 30; putDelta = 0.2; ccMode = "s";
    setChip($("dte1Chips"), "data-dte", 30);
    setChip($("dte2Chips"), "data-dte", 30);
    setChip($("dChips"), "data-delta", 0.2);
    setChip($("ccChips"), "data-cc", "s");
    render();
  });
  ["sym", "S", "IV", "R", "N", "K1", "K2", "PB", "CB"].forEach((id) => {
    $(id).addEventListener("input", () => {
      if (id === "S" || id === "IV" || id === "R") {
        // don't auto-overwrite K if user is typing K
      }
      render();
    });
    $(id).addEventListener("change", render);
  });
  render();
}

bind();
