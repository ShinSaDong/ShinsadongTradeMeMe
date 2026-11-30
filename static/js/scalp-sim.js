/* 일일 단타 시뮬레이션 화면
 * 데이터: /data/sim/index.json(날짜 목록), /data/sim/YYYY-MM-DD.json(그날 결과), rules.json, notes.json
 * 날짜를 누르면 적용 규칙 → 1억 계좌 재생(매수·매도가 시간 순서대로 움직임) → 결과·원인·법칙을 보여 줍니다.
 */
(function () {
  "use strict";
  const EN = !!window.TM_EN;
  const T = (ko, en) => (EN ? en : ko);
  const LOC = EN ? "en-US" : "ko-KR";
  const me = document.currentScript;
  const BASE = (me && me.dataset.base) || "/data/sim/";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const WIN = { morning: T("아침", "Morning"), lunch: T("점심", "Lunch"), afternoon: T("오후", "Afternoon") };
  const EXIT = { stop: T("손절", "Stop"), breakeven: T("본전", "Breakeven"), t1: T("1차 익절", "Target 1"), t2: T("2차 익절", "Target 2"), time: T("15:20 정리", "15:20 close") };
  const PAT_EN = { "페이크 이탈": "Fake breakdown", "진짜 지지": "True support", "장대 윗꼬리": "Long upper wick", "시초가 범위 돌파": "Opening range breakout", "이평선 눌림": "MA pullback", "전고 돌파": "Prior-high breakout", "전고 재돌파": "Prior-high re-break" };
  const pat = (n) => (EN ? PAT_EN[n] || n : n);
  const WD = EN ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["일", "월", "화", "수", "목", "금", "토"];

  const num = (v) => (v === null || v === undefined || !isFinite(v) ? "-" : Math.round(v).toLocaleString(LOC));
  function won(v, sign = true) {
    if (v === null || v === undefined || !isFinite(v)) return "-";
    const s = sign ? (v > 0 ? "+" : v < 0 ? "−" : "") : v < 0 ? "−" : "";
    const a = Math.abs(v);
    if (EN) return s + (a >= 1e6 ? (a / 1e6).toFixed(2) + "M" : Math.round(a).toLocaleString(LOC)) + " KRW";
    if (a >= 1e8) return s + (a / 1e8).toFixed(4).replace(/0+$/, "").replace(/\.$/, "") + "억원";
    if (a >= 1e4) return s + Math.round(a / 1e4).toLocaleString(LOC) + "만원";
    return s + Math.round(a).toLocaleString(LOC) + "원";
  }
  const pctS = (v) => (v === null || v === undefined ? "-" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2) + "%");
  const cls = (v) => (v > 0 ? "ss-up" : v < 0 ? "ss-dn" : "");
  const dayLabel = (iso) => { const d = new Date(iso + "T00:00:00Z"); return `${iso.slice(5, 7)}/${iso.slice(8, 10)}(${WD[d.getUTCDay()]})`; };
  const getJson = (u) => fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });

  const S = { idx: null, rules: null, notes: {}, d: null, tf: null, code: null, i: 0, play: null, speed: 3, follow: true, charts: null };

  // ---------- 날짜 목록 ----------
  async function init() {
    try {
      const [idx, rules, notes] = await Promise.all([
        getJson(BASE + "index.json"),
        getJson(BASE + "rules.json").catch(() => null),
        getJson(BASE + "notes.json").catch(() => ({})),
      ]);
      S.idx = idx; S.rules = rules; S.notes = notes || {};
    } catch (e) {
      $("simDays").innerHTML = `<div class="sub">${T("아직 시뮬레이션 결과가 없습니다. 거래일 15:45 이후 첫 결과가 올라옵니다.", "No simulation results yet. The first one appears after 15:45 KST on a trading day.")}</div>`;
      return;
    }
    if (S.rules) $("ruleVer").textContent = T(`규칙 ${S.rules.version} (${S.rules.updated})`, `Rules ${S.rules.version} (${S.rules.updated})`);
    renderDays();
    const want = (location.hash || "").slice(1);
    const first = S.idx.days.find((d) => d.date === want) || S.idx.days[0];
    if (first) openDay(first.date);
    window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (S.idx.days.some((d) => d.date === h) && (!S.d || S.d.date !== h)) openDay(h); });
  }

  function renderDays() {
    const days = S.idx.days;
    const tot = {};
    for (const d of days) for (const a of d.accounts) { const t = (tot[a.tf] = tot[a.tf] || { pnl: 0, n: 0, days: 0, up: 0 }); t.pnl += a.pnl; t.n += a.trades; t.days++; if (a.pnl > 0) t.up++; }
    $("simSum").innerHTML = days.length
      ? T(`${days.length}거래일 · 날짜마다 1억으로 새로 시작 · 누적 손익 `, `${days.length} trading days · each day starts fresh at KRW 100M · total P&L `) +
        Object.keys(tot).sort((a, b) => a - b).map((tf) => `<b>${tf}${T("분봉", "-min")}</b> <span class="${cls(tot[tf].pnl)}">${won(tot[tf].pnl)}</span> <span class="ss-mute">(${T("수익일", "up days")} ${tot[tf].up}/${tot[tf].days})</span>`).join(" · ")
      : "";
    $("simDays").innerHTML = days.map((d) => {
      const main = d.accounts[0] || { pnl: 0, trades: 0 };
      return `<button type="button" class="ss-day" data-date="${d.date}" aria-pressed="false">
        <span class="ss-dt">${dayLabel(d.date)}</span>
        <span class="badge sm ${d.dayType === "buy" ? "b-buy" : "b-sell"}">${d.dayType === "buy" ? T("외인 매수", "Foreign buy") : T("외인 매도", "Foreign sell")}</span>
        <span class="ss-pnl ${cls(main.pnl)}">${won(main.pnl)}</span>
        <span class="ss-mute">${d.accounts.map((a) => `${a.tf}${T("분", "m")} ${pctS(a.ret)}`).join(" · ")}</span>
      </button>`;
    }).join("");
    $("simDays").onclick = (e) => { const b = e.target.closest(".ss-day"); if (b) { history.replaceState(null, "", "#" + b.dataset.date); openDay(b.dataset.date); } };
  }

  async function openDay(date) {
    stop();
    document.querySelectorAll(".ss-day").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.date === date)));
    $("simDay").innerHTML = `<section class="card"><div class="sub">${T("불러오는 중…", "Loading…")}</div></section>`;
    let d;
    try { d = await getJson(`${BASE}${date}.json`); } catch (e) {
      $("simDay").innerHTML = `<section class="card"><div class="sub">${T("이 날짜 결과를 불러오지 못했습니다.", "Could not load this day.")}</div></section>`; return;
    }
    S.d = d;
    S.tf = d.accounts[0] ? d.accounts[0].tf : 1;
    S.i = 0;
    S.events = null;
    renderDay();
    pickDefaultStock();
    buildCharts();
    seek(S.d.accounts[0] ? S.d.accounts[0].equity.length - 1 : 0);
  }

  // ---------- 그날 화면 ----------
  function renderDay() {
    const d = S.d;
    const ex = EN ? d.explain.en : d.explain.ko;
    const note = S.notes[d.date];
    const frg = d.frg === null || d.frg === undefined ? T("자료 없음", "n/a") : (EN ? `${d.frg >= 0 ? "+" : "−"}KRW ${(Math.abs(d.frg) / 10).toFixed(1)}B` : `${d.frg >= 0 ? "+" : "−"}${num(Math.abs(d.frg))}억원`);
    const picks = d.plan.windows.map((w) => `<div class="ss-win"><div class="ss-win-h"><b>${WIN[w.id]}</b> <span class="ss-mute">${T("종목 선정", "pick")} ${w.pick[0].slice(0, 2)}:${w.pick[0].slice(2)}~${w.pick[1].slice(0, 2)}:${w.pick[1].slice(2)} · ${T("매매", "trade")} ${w.trade[0].slice(0, 2)}:${w.trade[0].slice(2)}~${w.trade[1].slice(0, 2)}:${w.trade[1].slice(2)}</span></div>
      <div class="ss-chips">${(d.picks[w.id] || []).map((p) => `<span class="ss-chip" title="${T("매수 우세", "buy share")} ${(p.buyRatio * 100).toFixed(0)}% · ${pctS(p.chg)}">${esc(p.name)} <small>${(p.buyRatio * 100).toFixed(0)}%</small></span>`).join("") || `<span class="ss-mute">${T("조건에 맞는 종목 없음", "No stock met the conditions")}</span>`}</div></div>`).join("");

    $("simDay").innerHTML = `
    <section class="card">
      <div class="ss-head"><h2>${dayLabel(d.date)} ${T("적용 규칙", "Rule applied")}</h2>
        <span class="badge ${d.dayType === "buy" ? "b-buy" : "b-sell"}">${d.dayType === "buy" ? T("외국인 매수세 강한 날", "Strong foreign buying") : T("외국인 매도세 강한 날", "Strong foreign selling")}</span>
        <span class="ss-mute">${T("규칙", "Rules")} ${esc(d.ruleVersion)}</span></div>
      <div class="sub">${T("09:30 코스피 외국인 순매수", "KOSPI foreign net at 09:30")} <b class="${cls(d.frg)}">${frg}</b>${d.frgSource ? ` <span class="ss-mute">(${esc(d.frgSource)})</span>` : ""} →
        ${d.plan.windows.map((w) => WIN[w.id]).join(" · ")} ${T("시간대", "window(s)")}, <b>${d.plan.tfs.join("/")}${T("분봉", "-min bars")}</b>.
        ${T(`시간대마다 직전 구간에 거래량이 많고 매수가 우세(${Math.round((S.rules?.pick?.minBuyRatio ?? 0.55) * 100)}% 이상)하며 오른 종목 상위 ${S.rules?.pick?.top ?? 10}개만 매매합니다.`, `In each window only the top ${S.rules?.pick?.top ?? 10} stocks by volume that rose with buy-side dominance (≥${Math.round((S.rules?.pick?.minBuyRatio ?? 0.55) * 100)}%) in the preceding interval are traded.`)}
        ${d.universeNote === "past" ? `<br><span class="ss-mute">${T("지난 날짜를 나중에 돌린 결과라 종목 후보는 실행 시점 순위를 썼습니다(근사).", "Re-run later, so the candidate list uses the ranking at run time (approximate).")}</span>` : ""}</div>
      <div class="ss-wins">${picks}</div>
    </section>

    <div class="ss-accts">${d.accounts.map((a) => `<button type="button" class="ss-acct" data-tf="${a.tf}" aria-pressed="${a.tf === S.tf}">
      <div class="ss-mute">${a.tf}${T("분봉 계좌", "-min account")}</div>
      <div class="ss-big ${cls(a.pnl)}">${won(a.end, false)}</div>
      <div><b class="${cls(a.pnl)}">${won(a.pnl)}</b> <span class="${cls(a.ret)}">(${pctS(a.ret)})</span></div>
      <div class="ss-mute">${T("거래", "trades")} ${a.trades} · ${T("승률", "win")} ${a.winRate ?? "-"}% · PF ${a.pf ?? "-"} · MDD ${won(a.mdd)}</div>
    </button>`).join("")}</div>

    <section class="card">
      <div class="ss-head"><h2>${T("재생 — 1억 계좌가 움직이는 모습", "Replay — the KRW 100M account in motion")}</h2>
        <div class="sc-controls">
          <button type="button" class="tab" id="ssPlay">▶ ${T("재생", "Play")}</button>
          <div class="seg" id="ssSpeed">${[1, 3, 10].map((s) => `<button type="button" class="seg-btn${s === S.speed ? " active" : ""}" data-s="${s}">${s}×</button>`).join("")}</div>
          <label class="chk"><input type="checkbox" id="ssFollow" ${S.follow ? "checked" : ""}> ${T("새로 산 종목 따라가기", "Follow new buys")}</label>
        </div></div>
      <div class="ss-time"><b id="ssClock">09:00</b><input type="range" id="ssRange" min="0" max="${(d.accounts[0]?.equity.length || 1) - 1}" value="0" aria-label="${T("시각", "Time")}"><span class="ss-mute" id="ssEq"></span></div>
      <div class="ss-grid">
        <div>
          <div class="ss-cap">${T("계좌 평가금액 (1억 기준선)", "Account value (KRW 100M baseline)")} <span class="ss-legend">${d.accounts.map((a, k) => `<i style="background:${COLORS[k]}"></i>${a.tf}${T("분", "m")}`).join(" ")}</span></div>
          <div class="ss-chart" id="ssEqChart"></div>
          <div class="ss-cap">${T("종목 분봉 · 매수 ▲ / 매도 ▼", "Stock bars · buy ▲ / sell ▼")} <span id="ssStockName"></span></div>
          <div class="ss-stocks" id="ssStocks"></div>
          <div class="ss-chart tall" id="ssPxChart"></div>
        </div>
        <div>
          <div class="ss-cap">${T("지금 보유", "Holding now")} <span class="ss-mute" id="ssCash"></span></div>
          <div id="ssHold" class="ss-hold"></div>
          <div class="ss-cap">${T("체결 기록", "Fills")}</div>
          <ol id="ssLog" class="ss-log"></ol>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>${T("결과 · 원인 · 법칙", "Result · Causes · Lessons")}</h2>
      <div class="ss-three">
        <div><h3>${T("결과", "Result")}</h3><ul>${ex.result.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        <div><h3>${T("원인", "Causes")}</h3><ul>${ex.cause.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        <div><h3>${T("법칙", "Lessons")}</h3><ul>${ex.law.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
      </div>
      ${note ? `<div class="ss-note"><b>${T("보완 메모", "Notes")}</b><p>${esc(EN ? note.en || note.ko : note.ko || note.en)}</p></div>` : ""}
    </section>

    <section class="card">
      <h2>${T("무엇이 벌고 무엇이 잃었나", "What made and lost money")}</h2>
      <div class="sub">${T("모든 계좌 거래를 합친 값", "All accounts combined")}</div>
      <div class="ss-three">
        ${statTable(T("패턴", "Pattern"), d.stats.byPattern, (k) => pat(k))}
        ${statTable(T("시간대", "Window"), d.stats.byWindow, (k) => WIN[k] || k)}
        ${statTable(T("청산", "Exit"), d.stats.byExit, (k) => EXIT[k] || k)}
      </div>
      ${d.whatIf && d.whatIf.length ? `<div class="legend-note">${T("가정 — 하루 손실 한도", "What if — daily loss limit")} −${d.whatIf[0].limitPct}%: ${d.whatIf.map((w) => `${w.tf}${T("분봉", "-min")} ${won(w.pnl)}${w.halted ? ` (${w.halted} ${T("중지", "stop")})` : ""}`).join(" · ")}</div>` : ""}
    </section>

    <section class="card">
      <div class="ss-head"><h2>${T("거래 내역", "Trades")}</h2><span class="ss-mute" id="ssTradeTf"></span></div>
      <div class="table-wrap"><table class="data ss-trades" id="ssTrades"></table></div>
      <div class="legend-note">${T("행을 누르면 그 거래 시각으로 재생 위치가 옮겨갑니다. 같은 1분 봉에서 손절가와 목표가에 함께 닿으면 손절을 먼저 처리했습니다(보수적).", "Tap a row to jump the replay to that trade. If a bar touched both stop and target, the stop was assumed first (conservative).")}</div>
    </section>

    ${S.rules && S.rules.changelog ? `<section class="card"><h2>${T("규칙 변경 이력", "Rule changes")}</h2><ul class="ss-chg">${[...S.rules.changelog].reverse().map((c) => `<li><b>${esc(c.ver)}</b> <span class="ss-mute">${esc(c.date)}</span> — ${esc(EN ? c.en : c.ko)}</li>`).join("")}</ul></section>` : ""}`;

    document.querySelectorAll(".ss-acct").forEach((b) => b.onclick = () => { S.tf = +b.dataset.tf; document.querySelectorAll(".ss-acct").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); S.events = null; pickDefaultStock(); renderTrades(); draw(); });
    $("ssPlay").onclick = () => (S.play ? stop() : start());
    $("ssSpeed").onclick = (e) => { const b = e.target.closest("[data-s]"); if (!b) return; S.speed = +b.dataset.s; $("ssSpeed").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b)); };
    $("ssFollow").onchange = (e) => { S.follow = e.target.checked; };
    $("ssRange").oninput = (e) => { stop(); seek(+e.target.value); };
    $("ssStocks").onclick = (e) => { const b = e.target.closest("[data-code]"); if (!b) return; S.code = b.dataset.code; S.pxKey = null; renderStocks(); draw(); };
    renderTrades();
  }

  const COLORS = ["#f0b90b", "#38bdf8", "#a78bfa"];

  function statTable(title, rows, label) {
    return `<div class="table-wrap"><table class="data"><thead><tr><th>${title}</th><th>${T("건", "n")}</th><th>${T("승률", "win")}</th><th>${T("손익", "P&L")}</th></tr></thead><tbody>${
      (rows || []).map((r) => `<tr><td>${esc(label(r.key))}</td><td>${r.n}</td><td>${r.winRate}%</td><td class="${cls(r.pnl)}">${won(r.pnl)}</td></tr>`).join("") || `<tr><td colspan="4">${T("거래 없음", "No trades")}</td></tr>`}</tbody></table></div>`;
  }

  const acct = () => S.d.accounts.find((a) => a.tf === S.tf) || S.d.accounts[0];
  const trades = () => S.d.trades.filter((t) => t.tf === S.tf);
  const clockAt = (i) => (acct() ? acct().equity[i][0] : "09:00");

  function pickDefaultStock() {
    const tr = trades();
    const cnt = {};
    for (const t of tr) cnt[t.code] = (cnt[t.code] || 0) + 1;
    const codes = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
    S.code = codes[0] || Object.keys(S.d.bars)[0] || null;
    S.pxKey = null;
    renderStocks();
  }

  function renderStocks() {
    const tr = trades();
    const agg = {};
    for (const t of tr) { const g = (agg[t.code] = agg[t.code] || { name: t.name, n: 0, pnl: 0 }); g.n++; g.pnl += t.pnl; }
    const list = Object.entries(agg).sort((a, b) => b[1].n - a[1].n);
    if (!list.length) for (const [c, v] of Object.entries(S.d.bars).slice(0, 6)) list.push([c, { name: v.name, n: 0, pnl: 0 }]);
    $("ssStocks").innerHTML = list.map(([c, g]) => `<button type="button" class="ss-stk${c === S.code ? " on" : ""}" data-code="${c}">${esc(g.name)}${g.n ? ` <small class="${cls(g.pnl)}">${g.n}${T("건", "")} ${won(g.pnl)}</small>` : ""}</button>`).join("");
    const b = S.d.bars[S.code];
    $("ssStockName").textContent = b ? `· ${b.name} (${S.code})` : "";
  }

  function renderTrades() {
    const tr = trades();
    $("ssTradeTf").textContent = `${S.tf}${T("분봉 계좌", "-min account")} · ${tr.length}${T("건", " trades")}`;
    $("ssTrades").innerHTML = `<thead><tr><th>${T("매수", "Buy")}</th><th>${T("종목", "Stock")}</th><th>${T("시간대", "Window")}</th><th>${T("패턴", "Pattern")}</th><th>${T("매수가", "Entry")}</th><th>${T("손절/목표", "Stop/Targets")}</th><th>${T("금액", "Amount")}</th><th>${T("청산", "Exits")}</th><th>${T("손익", "P&L")}</th></tr></thead><tbody>${
      tr.map((t, k) => `<tr data-k="${k}"><td>${t.t}</td><td class="nm">${esc(t.name)}</td><td>${WIN[t.win] || t.win}</td><td>${esc(pat(t.patternName))}</td><td>${num(t.entry)}</td><td class="ss-mute">${num(t.stop0)} / ${num(t.t1)} / ${num(t.t2)}</td><td>${won(t.cost, false)}</td><td class="ss-ex">${t.exits.map((x) => `${x.t} ${EXIT[x.why] || x.why} ${num(x.price)}`).join("<br>")}</td><td class="${cls(t.pnl)}">${won(t.pnl)}<br><small>${pctS(t.ret)}</small></td></tr>`).join("") || `<tr><td colspan="9">${T("이 계좌는 거래가 없었습니다.", "No trades in this account.")}</td></tr>`}</tbody>`;
    $("ssTrades").onclick = (e) => {
      const r = e.target.closest("tr[data-k]"); if (!r) return;
      const t = tr[+r.dataset.k]; S.code = t.code; S.pxKey = null; renderStocks();
      const i = acct().equity.findIndex((x) => x[0] === t.t);
      stop(); seek(i < 0 ? 0 : i);
      $("ssEqChart").scrollIntoView({ behavior: "smooth", block: "center" });
    };
  }

  // ---------- 차트 ----------
  const tsOf = (hm) => Date.UTC(+S.d.date.slice(0, 4), +S.d.date.slice(5, 7) - 1, +S.d.date.slice(8, 10), +hm.slice(0, 2), +hm.slice(3, 5)) / 1000;
  function mkChart(el, h) {
    return LightweightCharts.createChart(el, {
      autoSize: true, height: h,
      layout: { background: { color: "transparent" }, textColor: "#9aa3b2", fontSize: 11 },
      grid: { vertLines: { color: "rgba(255,255,255,.04)" }, horzLines: { color: "rgba(255,255,255,.06)" } },
      rightPriceScale: { borderColor: "#2a303c" },
      timeScale: { borderColor: "#2a303c", timeVisible: true, secondsVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { mode: 0 }, handleScroll: false, handleScale: false,
      localization: { priceFormatter: (v) => Math.round(v).toLocaleString(LOC) },
    });
  }
  function buildCharts() {
    if (!window.LightweightCharts) return;
    const eq = mkChart($("ssEqChart"));
    const lines = S.d.accounts.map((a, k) => eq.addLineSeries({ color: COLORS[k], lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: `${a.tf}${T("분", "m")}` }));
    lines[0] && lines[0].createPriceLine({ price: S.d.params.capital, color: "#9aa3b2", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: T("1억", "100M") });
    // 전체 시간 축을 미리 잡아 두기 위해 보이지 않는 선
    const axis = eq.addLineSeries({ color: "rgba(0,0,0,0)", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    axis.setData((S.d.accounts[0]?.equity || []).map((x) => ({ time: tsOf(x[0]), value: S.d.params.capital })));
    const px = mkChart($("ssPxChart"));
    const candles = px.addCandlestickSeries({ upColor: "#e5484d", downColor: "#3e7bfa", borderVisible: false, wickUpColor: "#e5484d", wickDownColor: "#3e7bfa" });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });
    const vol = px.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "" });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const pxAxis = px.addLineSeries({ color: "rgba(0,0,0,0)", priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    S.charts = { eq, lines, px, candles, vol, pxAxis, plines: [] };
  }

  function events() {
    if (S.events) return S.events;
    const ev = [];
    for (const t of trades()) {
      ev.push({ t: t.t, kind: "buy", tr: t, price: t.entry, qty: t.qty });
      for (const x of t.exits) ev.push({ t: x.t, kind: x.why, tr: t, price: x.price, qty: x.qty, pnl: x.pnl });
    }
    ev.sort((a, b) => a.t.localeCompare(b.t) || (a.kind === "buy" ? 1 : -1));
    return (S.events = ev);
  }

  function seek(i) {
    const a = acct(); if (!a) return;
    const prevClock = S.i != null ? clockAt(S.i) : "00:00";
    S.i = Math.max(0, Math.min(i, a.equity.length - 1));
    if (S.follow && S.play) {
      const nb = events().filter((e) => e.kind === "buy" && e.t > prevClock && e.t <= clockAt(S.i)).at(-1);
      if (nb && nb.tr.code !== S.code) { S.code = nb.tr.code; S.pxKey = null; renderStocks(); }
    }
    draw();
  }

  function draw() {
    const a = acct(); if (!a || !S.d) return;
    const now = clockAt(S.i);
    $("ssClock").textContent = now;
    $("ssRange").value = S.i;
    const eqNow = a.equity[S.i][1];
    $("ssEq").innerHTML = `${a.tf}${T("분봉", "-min")} <b class="${cls(eqNow - a.start)}">${won(eqNow, false)}</b> (${won(eqNow - a.start)})`;
    const C = S.charts;
    if (C) {
      S.d.accounts.forEach((acc, k) => C.lines[k].setData(acc.equity.slice(0, S.i + 1).map((x) => ({ time: tsOf(x[0]), value: x[1] }))));
      const B = S.d.bars[S.code];
      if (B) {
        if (S.pxKey !== S.code) {
          C.pxAxis.setData(B.b.map((r) => ({ time: tsOf(r[0]), value: B.b[0][1] })));
          C.px.timeScale().fitContent();
          S.pxKey = S.code;
        }
        const upto = B.b.filter((r) => r[0] <= now);
        C.candles.setData(upto.map((r) => ({ time: tsOf(r[0]), open: r[1], high: r[2], low: r[3], close: r[4] })));
        C.vol.setData(upto.map((r) => ({ time: tsOf(r[0]), value: r[5], color: r[4] >= r[1] ? "rgba(229,72,77,.4)" : "rgba(62,123,250,.4)" })));
        const mk = events().filter((e) => e.tr.code === S.code && e.t <= now).map((e) => e.kind === "buy"
          ? { time: tsOf(e.t), position: "belowBar", color: "#e5484d", shape: "arrowUp", text: T("매수", "Buy") }
          : { time: tsOf(e.t), position: "aboveBar", color: e.pnl >= 0 ? "#16c784" : "#3e7bfa", shape: "arrowDown", text: EXIT[e.kind] || e.kind });
        mk.sort((x, y) => x.time - y.time);
        C.candles.setMarkers(mk);
        for (const l of C.plines) C.candles.removePriceLine(l);
        C.plines = [];
        const pos = holdingsAt(now).find((h) => h.tr.code === S.code);
        if (pos) {
          const pl = (price, color, title) => C.plines.push(C.candles.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title }));
          pl(pos.tr.entry, "#e5484d", T("매수", "Entry")); pl(pos.stop, "#3e7bfa", T("손절", "Stop")); pl(pos.tr.t1, "#16c784", T("1차", "T1")); pl(pos.tr.t2, "#16c784", T("2차", "T2"));
        }
      } else { C.candles.setData([]); C.vol.setData([]); }
    }
    // 보유·체결 기록
    const H = holdingsAt(now);
    let mv = 0;
    const rows = H.map((h) => {
      const B = S.d.bars[h.tr.code];
      const last = B ? (B.b.filter((r) => r[0] <= now).at(-1) || [0, 0, 0, 0, h.tr.entry])[4] : h.tr.entry;
      const val = h.qty * last; mv += val;
      const u = (last - h.tr.entry) / h.tr.entry * 100;
      return `<button type="button" class="ss-hrow" data-code="${h.tr.code}"><b>${esc(h.tr.name)}</b> <span class="ss-mute">${h.tr.t} · ${num(h.qty)}${T("주", " sh")}</span><span class="${cls(u)}">${pctS(u)}</span></button>`;
    });
    const cash = eqNow - mv;
    $("ssCash").textContent = `${T("현금", "cash")} ${won(cash, false)} · ${T("보유", "held")} ${H.length}/${S.d.params.maxPositions}`;
    $("ssHold").innerHTML = rows.join("") || `<div class="ss-mute">${T("보유 종목 없음", "Nothing held")}</div>`;
    $("ssHold").onclick = (e) => { const b = e.target.closest("[data-code]"); if (b) { S.code = b.dataset.code; S.pxKey = null; renderStocks(); draw(); } };
    const ev = events().filter((e) => e.t <= now).slice(-12).reverse();
    $("ssLog").innerHTML = ev.map((e) => e.kind === "buy"
      ? `<li><span class="ss-mute">${e.t}</span> <b class="ss-up">${T("매수", "BUY")}</b> ${esc(e.tr.name)} ${num(e.price)} × ${num(e.qty)} <span class="ss-mute">${esc(pat(e.tr.patternName))}</span></li>`
      : `<li><span class="ss-mute">${e.t}</span> <b class="${e.pnl >= 0 ? "ss-gn" : "ss-dn"}">${EXIT[e.kind] || e.kind}</b> ${esc(e.tr.name)} ${num(e.price)} × ${num(e.qty)} <span class="${cls(e.pnl)}">${won(e.pnl)}</span></li>`).join("") || `<li class="ss-mute">${T("아직 체결 없음", "No fills yet")}</li>`;
  }

  function holdingsAt(now) {
    const out = [];
    for (const t of trades()) {
      if (t.t > now) continue;
      let qty = t.qty, stop = t.stop0;
      for (const x of t.exits) if (x.t <= now) { qty -= x.qty; if (x.why === "t1") stop = t.entry; }
      // 매수한 바로 그 분에 청산된 경우 포함 처리
      if (qty > 0) out.push({ tr: t, qty, stop });
    }
    return out;
  }

  // ---------- 재생 ----------
  function start() {
    const a = acct(); if (!a) return;
    if (S.i >= a.equity.length - 1) S.i = 0;
    $("ssPlay").textContent = "⏸ " + T("멈춤", "Pause");
    S.play = setInterval(() => {
      const n = S.i + S.speed;
      if (n >= a.equity.length - 1) { seek(a.equity.length - 1); stop(); return; }
      seek(n);
    }, 120);
  }
  function stop() {
    if (S.play) clearInterval(S.play);
    S.play = null;
    const b = $("ssPlay"); if (b) b.textContent = "▶ " + T("재생", "Play");
  }

  init();
})();
