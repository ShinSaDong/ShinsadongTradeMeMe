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
  const EXIT = { stop: T("손절", "Stop"), breakeven: T("본전", "Breakeven"), t1: T("1차 익절", "Target 1"), t2: T("2차 익절", "Target 2"), time: T("15:20 정리", "15:20 close"), grid_tp: T("VI 익절", "VI take profit"), grid_stop: T("VI 손절", "VI stop"), grid_time: T("VI 시간 손절", "VI time stop"), grid_close: T("VI 마감 정리", "VI close-out") };
  const PAT_EN = { "페이크 이탈": "Fake breakdown", "진짜 지지": "True support", "장대 윗꼬리": "Long upper wick", "시초가 범위 돌파": "Opening range breakout", "이평선 눌림": "MA pullback", "전고 돌파": "Prior-high breakout", "전고 재돌파": "Prior-high re-break", "VI 분할매수": "VI grid" };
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
  // 저장된 결과(매일 15:45 자동 실행) + 사이트 수급 저장소에 있는 최근 거래일(최대 20일)
  // 저장 결과가 없는 날짜를 누르면 브라우저가 그 자리에서 시뮬레이션합니다.
  const JS = (me && me.dataset.js) || "/js/";
  const API = (me && me.dataset.api) || "/api/";
  const ymd = (iso) => iso.replace(/-/g, "");
  const isoOf = (d8) => `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}`;
  const todayIso = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  S.live = {};

  async function init() {
    const [idx, rules, notes, flow] = await Promise.all([
      getJson(BASE + "index.json").catch(() => ({ days: [] })),
      getJson(BASE + "rules.json").catch(() => null),
      getJson(BASE + "notes.json").catch(() => ({})),
      getJson(API + "flow?step=5").catch(() => null),
    ]);
    S.idx = idx && Array.isArray(idx.days) ? idx : { days: [] };
    S.rules = rules; S.notes = notes || {};
    const set = new Set(S.idx.days.map((d) => d.date));
    for (const d8 of (flow && flow.days) || []) if (/^\d{8}$/.test(d8)) set.add(isoOf(d8));
    if (flow && flow.date && /^\d{8}$/.test(flow.date)) set.add(isoOf(flow.date));
    S.dates = [...set].filter((d) => d <= todayIso()).sort((a, b) => b.localeCompare(a));
    if (S.rules) $("ruleVer").textContent = T(`규칙 ${S.rules.version} (${S.rules.updated})`, `Rules ${S.rules.version} (${S.rules.updated})`);
    if (!S.dates.length) {
      $("simDays").innerHTML = `<div class="sub">${T("날짜 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.", "Could not load the list of days. Please try again shortly.")}</div>`;
      return;
    }
    renderDays();
    const want = (location.hash || "").slice(1);
    const first = S.dates.includes(want) ? want : (S.idx.days[0] ? S.idx.days[0].date : S.dates[0]);
    openDay(first);
    window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (S.dates.includes(h) && (!S.d || S.d.date !== h)) openDay(h); });
  }

  const summaryOf = (date) => {
    if (S.live[date]) { const d = S.live[date]; return { dayType: d.dayType, accounts: d.accounts.map((a) => ({ tf: a.tf, pnl: a.pnl, ret: a.ret })), live: true }; }
    return S.idx.days.find((x) => x.date === date) || null;
  };

  function renderDays() {
    const curP = S.rules && S.rules.primary;
    // 대표 누적은 지금 대표 규칙 결과가 있는 날만 더합니다(예전 규칙으로만 남은 날은 빼기)
    const days = S.idx.days.filter((d) => !curP || (d.primary || "r1") === curP);
    const tot = {};
    for (const d of days) for (const a of d.accounts) { const t = (tot[a.tf] = tot[a.tf] || { pnl: 0, n: 0, days: 0, up: 0 }); t.pnl += a.pnl; t.n += a.trades; t.days++; if (a.pnl > 0) t.up++; }
    $("simSum").innerHTML = T("날짜를 누르면 그날 규칙으로 시뮬레이션합니다. 저장된 결과가 없는 날은 지금 이 화면에서 바로 계산해요(30초 안팎). ", "Tap a date to simulate it with that day's rule. Days without a saved result are computed right here in your browser (about 30 s). ") +
      (days.length ? `<br>${T(`저장된 ${days.length}거래일 대표(${VMARK[curP] || "-"}) 결과 누적 손익 `, `Headline (${VMARK[curP] || "-"}) total over ${days.length} saved days `)}` +
        Object.keys(tot).sort((a, b) => a - b).map((tf) => `<b>${tf}${T("분봉", "-min")}</b> <span class="${cls(tot[tf].pnl)}">${won(tot[tf].pnl)}</span> <span class="ss-mute">(${T("수익일", "up days")} ${tot[tf].up}/${tot[tf].days})</span>`).join(" · ") : "");
    renderCal();
    renderCompare();
  }

  // ---------- 규칙별 비교표 (저장된 날짜 전체) ----------
  const VIDS_ALL = ["r1", "r2", "r3", "r4"];
  const VMARK = { r1: "①", r2: "②", r3: "③", r4: "④" };
  const vids = () => VIDS_ALL.filter((id) => !S.rules || !S.rules.variants || S.rules.variants[id]);
  const vName = (id) => { const v = S.rules && S.rules.variants && S.rules.variants[id]; return v ? (EN ? v.en : v.ko) : id; };
  function renderCompare() {
    const el = $("simCmp"); if (!el) return;
    const days = S.idx.days.filter((d) => d.variants && d.variants.r1);
    if (!days.length) { el.innerHTML = `<div class="sub">${T("규칙별 비교 결과를 만드는 중입니다.", "Rule comparison is being prepared.")}</div>`; return; }
    const tfs = [1, 3, 5];
    const VIDS = vids();
    const tot = {}; // id|tf -> {pnl, up, n, trades}
    for (const d of days) for (const id of VIDS) for (const a of (d.variants[id] || [])) {
      const k = id + "|" + a.tf; const t = (tot[k] = tot[k] || { pnl: 0, up: 0, n: 0, trades: 0, worst: 0 });
      t.pnl += a.pnl; t.n++; t.trades += a.trades; if (a.pnl > 0) t.up++; t.worst = Math.min(t.worst, a.pnl);
    }
    const best = {}; for (const tf of tfs) best[tf] = VIDS.map((id) => tot[id + "|" + tf]).filter(Boolean).reduce((m, t) => Math.max(m, t.pnl), -Infinity);
    const cell = (id, tf) => { const t = tot[id + "|" + tf]; if (!t) return `<td class="ss-mute">-</td>`; return `<td class="${t.pnl === best[tf] ? "ss-best" : ""}"><b class="${cls(t.pnl)}">${won(t.pnl)}</b><br><small class="ss-mute">${T("수익일", "up")} ${t.up}/${t.n} · ${T("최악", "worst")} ${won(t.worst)} · ${t.trades}${T("건", "")}</small></td>`; };
    const dayRows = days.map((d) => `<tr><td><a href="#${d.date}">${d.date.slice(5).replace("-", "/")}</a> <span class="ss-mute">${d.dayType === "buy" ? T("매수일", "buy") : T("매도일", "sell")}</span></td>${tfs.map((tf) => VIDS.map((id) => { const a = (d.variants[id] || []).find((x) => x.tf === tf); return a ? `<td class="${cls(a.pnl)}">${won(a.pnl)}</td>` : `<td class="ss-mute">-</td>`; }).join("")).join("")}</tr>`).join("");
    el.innerHTML = `
      <div class="sub">${T(`저장된 ${days.length}거래일을 같은 종목 후보로 모든 규칙을 계산한 누적 손익입니다. 칸마다 가장 좋은 규칙에 테두리를 칠했습니다. ④ VI 분할매수는 1분봉만 쓰고, 원자료가 있는 날부터 계산했습니다.`, `Cumulative P&L of every rule set over ${days.length} saved days, using the same candidate lists. The best rule in each column is outlined. ④ VI grid uses 1-minute bars only and starts from the first day with raw data.`)}</div>
      <div class="table-wrap"><table class="data ss-cmp"><thead><tr><th>${T("규칙", "Rule")}</th>${tfs.map((tf) => `<th>${tf}${T("분봉", "-min")}</th>`).join("")}</tr></thead><tbody>
        ${VIDS.map((id) => `<tr><td><b>${esc(vName(id))}</b>${S.rules && S.rules.primary === id ? ` <span class="badge b-buy">${T("대표", "headline")}</span>` : ""}<br><small class="ss-mute">${esc(S.rules && S.rules.variants && S.rules.variants[id] ? (EN ? S.rules.variants[id].descEn : S.rules.variants[id].descKo) : "")}</small></td>${tfs.map((tf) => cell(id, tf)).join("")}</tr>`).join("")}
      </tbody></table></div>
      <details class="ss-cmp-days"><summary>${T("날짜별로 보기", "By day")}</summary>
        <div class="table-wrap"><table class="data ss-cmp-d"><thead><tr><th rowspan="2">${T("날짜", "Day")}</th>${tfs.map((tf) => `<th colspan="${VIDS.length}">${tf}${T("분봉", "-min")}</th>`).join("")}</tr><tr>${tfs.map(() => VIDS.map((id) => `<th>${VMARK[id] || id}</th>`).join("")).join("")}</tr></thead><tbody>${dayRows}</tbody></table></div>
      </details>`;
  }

  // ---------- 월 달력 ----------
  // 휴장일(주말 외): 한국거래소 공휴일·연말 휴장
  const KRX_OFF = { "2026-10-05": T("추석 연휴", "Chuseok"), "2026-10-09": T("한글날", "Hangul Day"), "2026-12-25": T("크리스마스", "Christmas"), "2026-12-31": T("연말 휴장", "Year-end"), "2027-01-01": T("새해", "New Year"), "2027-02-08": T("설 연휴", "Lunar NY"), "2027-02-09": T("설 대체", "Lunar NY"), "2027-03-01": T("삼일절", "Mar 1"), "2027-05-03": T("노동절 대체", "Labor Day"), "2027-05-05": T("어린이날", "Children's Day"), "2027-05-13": T("부처님오신날", "Buddha's Bday") };
  function renderCal() {
    if (!S.month) S.month = (S.sel || S.dates[0] || todayIso()).slice(0, 7);
    const [Y, M] = S.month.split("-").map(Number);
    const first = new Date(Date.UTC(Y, M - 1, 1));
    const start = first.getTime() - first.getUTCDay() * 864e5;
    const avail = new Set(S.dates);
    const minM = (S.dates.at(-1) || todayIso()).slice(0, 7), maxM = todayIso().slice(0, 7);
    const cells = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start + i * 864e5).toISOString().slice(0, 10); if (i >= 35 && d.slice(0, 7) !== S.month) break; cells.push(d); }
    const short = (v) => {
      if (EN) return (v > 0 ? "+" : v < 0 ? "−" : "") + (Math.abs(v) / 1e6).toFixed(2) + "M";
      const a = Math.abs(v), sgn = v > 0 ? "+" : v < 0 ? "−" : "";
      return sgn + (a >= 1e4 ? Math.round(a / 1e4).toLocaleString(LOC) + "만" : Math.round(a).toLocaleString(LOC));
    };
    const wds = EN ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["일", "월", "화", "수", "목", "금", "토"];
    $("simDays").innerHTML = `<div class="ss-calnav">
        <button type="button" class="tab" data-m="-1" ${S.month <= minM ? "disabled" : ""} aria-label="${T("이전 달", "Previous month")}">◀</button>
        <b>${EN ? new Date(Date.UTC(Y, M - 1, 1)).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : `${Y}년 ${M}월`}</b>
        <button type="button" class="tab" data-m="1" ${S.month >= maxM ? "disabled" : ""} aria-label="${T("다음 달", "Next month")}">▶</button>
        <span class="ss-mute">${T("■ 수익 ■ 손실 · 거래 없음 = 대표 규칙이 쉰 날(① 기본 결과 함께 표시) · ▶ 눌러서 계산 · 회색은 휴장·자료 없음", "■ gain ■ loss · No trade = headline rule sat out (rule ① shown) · ▶ tap to compute · grey = closed / no data")}</span></div>
      <div class="ss-cal">${wds.map((w, i) => `<div class="ss-wd ${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${w}</div>`).join("")}${cells.map((d) => {
        const w = new Date(d + "T00:00:00Z").getUTCDay();
        const out = d.slice(0, 7) !== S.month;
        const off = w === 0 || w === 6 || KRX_OFF[d];
        const sum = summaryOf(d);
        const can = !off && (avail.has(d) || sum);
        const curP = S.rules && S.rules.primary;
        const noP = sum && !sum.live && curP && (sum.primary || "r1") !== curP && !(sum.variants && sum.variants[curP]);
        const cl = ["ss-cell", out ? "out" : "", w === 0 ? "sun" : w === 6 ? "sat" : "", off ? "off" : "", d === todayIso() ? "today" : "", can ? "can" : "", sum && !noP ? (sum.accounts[0]?.pnl > 0 ? "gain" : sum.accounts[0]?.pnl < 0 ? "loss" : "flat") : ""].join(" ");
        // 대표 결과가 거래 0건인 날(매도일에 ② 게이트가 하루 종일 정지 등): "거래 없음" + ① 기본 결과를 함께 표시
        const a0 = sum && sum.accounts[0];
        const r1 = sum && !sum.live && a0 && a0.trades === 0 && sum.variants && sum.variants.r1 ? sum.variants.r1.find((x) => x.tf === a0.tf && x.trades > 0) : null;
        const typeTag = sum ? `<span class="ss-ct ${sum.dayType === "buy" ? "b" : "s"}">${sum.dayType === "buy" ? T("매수일", "buy") : T("매도일", "sell")}${sum.live ? " ·" + T("계산", "run") : ""}</span>` : "";
        const body = noP
          ? `<span class="ss-cnt">${T(`${VMARK[curP] || curP} 자료 없음`, `No ${VMARK[curP] || curP} data`)}</span><span class="ss-cr1 ${a0 && a0.pnl > 0 ? "up" : a0 && a0.pnl < 0 ? "dn" : ""}" title="${T("예전 규칙 결과", "Result under the older rule")}">${esc(sum.ruleVersion || "")} ${short(a0?.pnl || 0)}</span>${typeTag}`
          : r1
          ? `<span class="ss-cnt">${T("거래 없음", "No trade")}</span><span class="ss-cr1 ${r1.pnl > 0 ? "up" : r1.pnl < 0 ? "dn" : ""}" title="${T("① 기본 규칙 결과", "Rule ① basic result")}">① ${short(r1.pnl)}</span>${typeTag}`
          : sum
          ? `<span class="ss-cv">${short(sum.accounts[0]?.pnl || 0)}</span>${typeTag}`
          : can ? `<span class="ss-crun">▶ ${T("계산", "run")}</span>` : KRX_OFF[d] && !out ? `<span class="ss-coff">${esc(KRX_OFF[d])}</span>` : "";
        return can
          ? `<button type="button" class="${cl}" data-date="${d}" aria-pressed="${S.sel === d}" aria-label="${d}"><span class="ss-cn">${+d.slice(8)}</span>${body}</button>`
          : `<div class="${cl}"><span class="ss-cn">${+d.slice(8)}</span>${body}</div>`;
      }).join("")}</div>`;
    $("simDays").onclick = (e) => {
      const m = e.target.closest("[data-m]");
      if (m) { const [y, mo] = S.month.split("-").map(Number); S.month = new Date(Date.UTC(y, mo - 1 + +m.dataset.m, 1)).toISOString().slice(0, 7); renderCal(); return; }
      const b = e.target.closest("[data-date]");
      if (b) { history.replaceState(null, "", "#" + b.dataset.date); openDay(b.dataset.date); }
    };
  }

  async function openDay(date, force = false) {
    stop();
    S.sel = date;
    S.month = date.slice(0, 7);
    renderCal();
    let d = !force && S.live[date];
    if (!d && !force && S.idx.days.some((x) => x.date === date)) {
      $("simDay").innerHTML = `<section class="card"><div class="sub">${T("불러오는 중…", "Loading…")}</div></section>`;
      d = await getJson(`${BASE}${date}.json`).catch(() => null);
    }
    if (!d) d = await runLive(date);
    if (!d) return;
    S.d = d;
    S.tf = d.accounts[0] ? d.accounts[0].tf : 1;
    S.i = 0;
    S.events = null;
    renderDay();
    pickDefaultStock();
    buildCharts();
    seek(S.d.accounts[0] ? S.d.accounts[0].equity.length - 1 : 0);
  }

  // ---------- 브라우저에서 바로 시뮬레이션 ----------
  let SimCore = null;
  async function runLive(date) {
    const box = $("simDay");
    const say = (msg, pct) => { box.innerHTML = `<section class="card"><h2>${dayLabel(date)} ${T("시뮬레이션 중", "Simulating")}</h2><div class="sub">${msg}</div><div class="ss-prog"><i style="width:${Math.round(pct)}%"></i></div></section>`; };
    const fail = (msg) => { box.innerHTML = `<section class="card"><h2>${dayLabel(date)}</h2><div class="sub">${msg}</div><button type="button" class="tab" id="ssRetry">↻ ${T("다시 시도", "Retry")}</button></section>`; $("ssRetry").onclick = () => openDay(date, true); return null; };
    try {
      if (!S.rules) S.rules = await getJson(BASE + "rules.json");
      const rule = S.rules;
      say(T("규칙과 계산 엔진 불러오는 중…", "Loading the rules and engine…"), 3);
      if (!window.Scalp) throw new Error("engine");
      if (!SimCore) { SimCore = await import(JS + "sim-core.mjs"); SimCore.setEngine(window.Scalp); }
      const d8 = ymd(date);
      const isToday = date === todayIso();

      say(T("09:30 외국인 수급 확인 중…", "Checking foreign flow at 09:30…"), 6);
      let frg = null, frgSource = null, market = { kospi: null, kosdaq: null, frgClose: null }, frgSeries = null;
      try {
        const f = await getJson(`${API}flow?date=${d8}&step=1`);
        const snaps = (f.snaps || []).filter((x) => x.markets && x.markets[rule.dayType.market]);
        const at = snaps.filter((x) => x.slot <= rule.dayType.slot).at(-1);
        if (at && at.slot >= "0920") { frg = at.markets[rule.dayType.market].deal?.frg ?? null; frgSource = T(`${at.slot.slice(0, 2)}:${at.slot.slice(2)} 스냅샷`, `${at.slot.slice(0, 2)}:${at.slot.slice(2)} snapshot`); }
        frgSeries = snaps.map((x) => [(+x.slot.slice(0, 2)) * 60 + (+x.slot.slice(2, 4)), x.markets[rule.dayType.market].deal?.frg ?? null]).filter((x) => x[1] !== null);
        const last = snaps.at(-1);
        if (last) market = { kospi: last.markets.KOSPI?.rate ?? null, kosdaq: last.markets.KOSDAQ?.rate ?? null, frgClose: last.markets.KOSPI?.deal?.frg ?? null };
      } catch (e) { /* 수급 없으면 '자료 없음'으로 진행 */ }

      say(T("거래대금 상위 종목 불러오는 중…", "Loading the top stocks by value…"), 9);
      const rk = await getJson(`${API}rank?n=${rule.universe.n}&by=${rule.universe.by}&etf=${rule.universe.etf ? 1 : 0}`);
      const uni = (rk.stocks || []).slice(0, rule.universe.n);
      if (!uni.length) throw new Error("rank");

      const stocks = [];
      let done = 0;
      const one = async (s) => {
        try {
          const r = await getJson(`${API}kr?code=${s.code}&type=minute&date=${d8}`);
          const bars = (r.bars || []).filter((b) => b.v >= 0).sort((a, b) => a.ts - b.ts);
          if (bars.length > 30) stocks.push({ code: s.code, name: s.name, bars });
        } catch (e) { /* 그 종목만 건너뜀 */ }
        done++;
        say(T(`종목 1분봉 불러오는 중… ${done}/${uni.length}`, `Loading 1-minute bars… ${done}/${uni.length}`), 10 + done / uni.length * 80);
      };
      for (let i = 0; i < uni.length; i += 6) await Promise.all(uni.slice(i, i + 6).map(one));
      if (stocks.length < 10) return fail(T(`분봉이 있는 종목이 ${stocks.length}개뿐이라 계산하지 않았습니다. 휴장일이거나 너무 오래된 날짜일 수 있어요.`, `Only ${stocks.length} stocks had minute bars, so nothing was computed. It may be a market holiday or too far back.`));

      say(T("규칙대로 사고파는 중…", "Trading by the rules…"), 94);
      await new Promise((r) => setTimeout(r, 30));
      const order = new Map(uni.map((s, i) => [s.code, i]));
      stocks.sort((a, b) => order.get(a.code) - order.get(b.code));
      const res = SimCore.simulateDay({ date, rule, frg, frgSource, market, stocks, frgSeries });
      res.generatedAt = new Date().toISOString();
      res.universeNote = isToday ? null : "past";
      res.live = true;
      if (isToday && new Date(Date.now() + 9 * 3600e3).toISOString().slice(11, 16) < "15:30") res.partial = true;
      S.live[date] = res;
      renderDays();
      return res;
    } catch (e) {
      return fail(T("시뮬레이션에 필요한 자료를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.", "Could not load the data needed for the simulation. Please try again shortly.") + ` <span class="ss-mute">(${esc(e.message || e)})</span>`);
    }
  }

  // 대표 규칙이 ④ VI 3분할(grid)인 날
  const isGrid = (d) => !!(d && d.grid && d.grid.id === d.primary);
  const vDesc = (id) => { const v = S.rules && S.rules.variants && S.rules.variants[id]; return v ? (EN ? v.descEn : v.descKo) : ""; };
  const gridPlanText = (d) => { const ids = ["r1", "r2", "r3"].filter((id) => d.variants && d.variants[id]); const v = ids.length ? d.variants[ids[0]] : null; return v ? `${(v.windows || []).map((w) => WIN[w]).join(" · ")} ${T("시간대", "window(s)")}, <b>${(v.tfs || []).join("/")}${T("분봉", "-min bars")}</b>.` : ""; };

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
        <span class="ss-mute">${T("규칙", "Rules")} ${esc(d.ruleVersion)}${d.live ? " · " + T("이 화면에서 방금 계산", "computed here just now") : " · " + T("저장된 결과", "saved result")}</span>
        <button type="button" class="tab" id="ssRerun">↻ ${T("지금 규칙으로 다시 시뮬레이션", "Re-run with current rules")}</button></div>
      ${d.partial ? `<div class="legend-note">${T("장중에 계산해서 지금 시각까지만 반영됐습니다. 15:45 이후 다시 눌러 주세요.", "Computed during the session, so only data up to now is included. Re-run after 15:45 KST.")}</div>` : ""}
      ${isGrid(d) ? `<div class="sub">${T("대표 규칙", "Headline rule")} <b>${esc(vName(d.primary))}</b>: ${esc(vDesc(d.primary))}</div>` : ""}
      <div class="sub">${isGrid(d) ? T("①~③ 기준 — ", "For ①–③ — ") : ""}${T("09:30 코스피 외국인 순매수", "KOSPI foreign net at 09:30")} <b class="${cls(d.frg)}">${frg}</b>${d.frgSource ? ` <span class="ss-mute">(${esc(d.frgSource)})</span>` : ""} →
        ${isGrid(d) ? gridPlanText(d) : `${d.plan.windows.map((w) => WIN[w.id]).join(" · ")} ${T("시간대", "window(s)")}, <b>${d.plan.tfs.join("/")}${T("분봉", "-min bars")}</b>.`}
        ${T(`시간대마다 직전 구간에 거래량이 많고 매수가 우세(${Math.round((S.rules?.pick?.minBuyRatio ?? 0.55) * 100)}% 이상)하며 오른 종목 상위 ${S.rules?.pick?.top ?? 10}개만 매매합니다.`, `In each window only the top ${S.rules?.pick?.top ?? 10} stocks by volume that rose with buy-side dominance (≥${Math.round((S.rules?.pick?.minBuyRatio ?? 0.55) * 100)}%) in the preceding interval are traded.`)}
        ${d.universeNote === "past" ? `<br><span class="ss-mute">${T("지난 날짜를 나중에 돌린 결과라 종목 후보는 실행 시점 순위를 썼습니다(근사).", "Re-run later, so the candidate list uses the ranking at run time (approximate).")}</span>` : ""}</div>
      <div class="ss-wins">${picks}</div>
      ${d.variants ? `<div class="ss-vrow"><b>${T("같은 날 규칙별 결과", "Same day by rule")}</b>${vids().filter((id) => d.variants[id]).map((id) => `<div class="ss-v${id === d.primary ? " on" : ""}"><span>${esc(vName(id))}</span>${d.variants[id].accounts.map((a) => `<em>${a.tf}${T("분", "m")} <b class="${cls(a.pnl)}">${won(a.pnl)}</b> <small class="ss-mute">${a.trades}${T("건", "")}</small></em>`).join("")}</div>`).join("")}</div>` : ""}
      ${d.gate ? `<div class="legend-note">${T("② 외국인 수급 감시", "② Foreign-flow watch")}: ${T("시작 상태", "start")} <b>${d.gate.init ? T("매매", "on") : T("정지", "paused")}</b>${d.gate.log.length ? " → " + d.gate.log.map((g) => `${g.t} <b class="${g.on ? "pos" : "neg"}">${g.on ? T("재개", "resume") : T("정지", "pause")}</b> <span class="ss-mute">(${T("10분", "10m")} ${g.d > 0 ? "+" : ""}${num(g.d)}${T("억", "")} · ${T("누적", "total")} ${num(g.cum)}${T("억", "")})</span>`).join(" → ") : " · " + T("하루 종일 상태 유지", "no change all day")}</div>` : ""}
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

    ${gridSection(d)}

    <section class="card">
      <div class="ss-head"><h2>${T("거래 내역", "Trades")}</h2><span class="ss-mute" id="ssTradeTf"></span></div>
      <div class="table-wrap"><table class="data ss-trades" id="ssTrades"></table></div>
      <div class="legend-note">${T("행을 누르면 그 거래 시각으로 재생 위치가 옮겨갑니다. 같은 1분 봉에서 손절가와 목표가에 함께 닿으면 손절을 먼저 처리했습니다(보수적).", "Tap a row to jump the replay to that trade. If a bar touched both stop and target, the stop was assumed first (conservative).")}</div>
    </section>

    ${S.rules && S.rules.changelog ? `<section class="card"><h2>${T("업데이트 내역 (규칙 변경)", "Update history (rule changes)")}</h2><ul class="ss-chg">${[...S.rules.changelog].reverse().map((c) => `<li><b>${esc(c.ver)}</b> <span class="ss-mute">${esc(c.date)}</span> — ${esc(EN ? c.en : c.ko)}</li>`).join("")}</ul></section>` : ""}`;

    document.querySelectorAll(".ss-acct").forEach((b) => b.onclick = () => { S.tf = +b.dataset.tf; document.querySelectorAll(".ss-acct").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); S.events = null; pickDefaultStock(); renderTrades(); draw(); });
    $("ssRerun").onclick = () => openDay(S.d.date, true);
    $("ssPlay").onclick = () => (S.play ? stop() : start());
    $("ssSpeed").onclick = (e) => { const b = e.target.closest("[data-s]"); if (!b) return; S.speed = +b.dataset.s; $("ssSpeed").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b)); };
    $("ssFollow").onchange = (e) => { S.follow = e.target.checked; };
    $("ssRange").oninput = (e) => { stop(); seek(+e.target.value); };
    if ($("ssGrid")) $("ssGrid").onclick = (e) => {
      const r = e.target.closest("[data-gcode]"); if (!r) return;
      if (S.d.bars[r.dataset.gcode]) { S.code = r.dataset.gcode; S.pxKey = null; renderStocks(); }
      const i = acct().equity.findIndex((x) => x[0] === r.dataset.gt);
      stop(); seek(i < 0 ? S.i : i);
      $("ssPxChart").scrollIntoView({ behavior: "smooth", block: "center" });
    };
    $("ssStocks").onclick = (e) => { const b = e.target.closest("[data-code]"); if (!b) return; S.code = b.dataset.code; S.pxKey = null; renderStocks(); draw(); };
    renderTrades();
  }

  const COLORS = ["#f0b90b", "#38bdf8", "#a78bfa"];

  // ---------- ④ VI 분할매수: 그날 추정한 상승 VI와 매매 ----------
  const GST = { early: T("09:30 전 해제", "before 09:30"), late: T("해제 시각 범위 뒤", "released too late"), busy: T("같은 종목 진행 중", "already in play"), nofill: T("1차 안 잡힘", "1st buy not hit"), skip: T("매매 끝난 뒤", "after cut-off"), maxed: T("종목당 하루 2번 다 씀", "2 entries already used"), lowvalue: T("거래대금 10억 미만", "under KRW 1B traded"), collapsed: T("이미 1% 넘게 무너짐", "already collapsed >1%"), grid_tp: T("익절", "take profit"), grid_stop: T("손절", "stop"), grid_time: T("시간 손절", "time stop"), grid_close: T("마감 정리", "close-out"), time: T("15:20 정리", "15:20 close") };
  function gridSection(d) {
    const G = d.grid;
    if (!G) return "";
    const v = d.variants && d.variants[G.id] && d.variants[G.id].accounts[0];
    const c = G.cfg || {};
    const hm = (s) => (s && s.length === 4 ? s.slice(0, 2) + ":" + s.slice(2) : s || "");
    const rows = G.trades.map((t) => `<tr data-gcode="${esc(t.code)}" data-gt="${esc(t.t)}"><td>${esc(t.vi.rel)}<br><small class="ss-mute">${T("발동", "trig")} ${esc(t.vi.trig)}</small></td><td class="nm">${esc(t.name)}</td><td>${num(t.vi.P)}</td>
      <td>${t.legs.map((l, k) => `<span class="ss-leg">${k + 1}${T("차", "")} ${l.t} ${num(l.price)}</span>`).join("<br>")}</td>
      <td>${num(t.avg)}<br><small class="ss-mute">${T("목표", "tgt")} ${num(t.t1)} · ${T("손절", "stop")} ${num(t.stop0)}</small></td>
      <td class="ss-ex">${t.exits.map((x) => `${x.t} ${EXIT[x.why] || x.why} ${num(x.price)}`).join("<br>")}</td>
      <td class="${cls(t.pnl)}">${won(t.pnl)}<br><small>${pctS(t.ret)}</small></td></tr>`).join("");
    const other = G.events.filter((e) => !["grid_tp", "grid_stop", "grid_time", "grid_close", "time"].includes(e.status));
    return `<section class="card">
      <div class="ss-head"><h2>${esc(vName(G.id))} — ${T("오늘 포착한 VI와 매매", "today's VIs and trades")}</h2>
        ${v ? `<span><b class="${cls(v.pnl)}">${won(v.pnl)}</b> <span class="ss-mute">${T("거래", "trades")} ${v.trades} · ${T("승률", "win")} ${v.winRate ?? "-"}% · MDD ${won(v.mdd)}</span></span>` : ""}</div>
      <div class="sub">${c.stopFromAvgPct ? T(`거래대금 상위 종목의 1분봉으로 정적 VI(기준가 +${c.viPct ?? 10}%)를 추정했습니다. 숫자는 자동매매 프로그램(12-16 규칙)과 같습니다. ${hm(c.releaseFrom)}~${hm(c.releaseUntil)}에 해제되고 누적 거래대금 ${Math.round((c.minValueKrw || 0) / 1e8)}억 이상이면 해제 직후 가격 P의 −${c.entryDropPct}%에 1차, 직전 차수 −${c.stepPct}%마다 다음 차수(비중 ${(c.weights || []).map((x) => Math.round(x * 100)).join("·")}%)를 삽니다. 3차는 반등을 확인한 뒤에만 사고, 반등 없이 3차 가격이 오면 전량 손절합니다. 평균가 +${c.tpPct}%에 전량 익절, 3차까지 산 뒤 평균가 −${c.stopFromAvgPct}%에 전량 손절, 첫 체결 ${c.holdMaxMin}분 뒤 시간 손절, ${hm(c.closeAt)} 정리. 위험 VI(재발동·시가 대비 +${c.riskRunPct}%·거래대금 ${Math.round((c.riskValueKrw || 0) / 1e8)}억 미만)는 1차만 절반을 삽니다. ①~③과 따로 운용하는 1분봉 1억 계좌입니다.`, `Static VIs (+${c.viPct ?? 10}% from the reference price) were estimated from 1-minute bars of the top stocks by value, using the same numbers as the auto-trading program (12-16 rules). If released ${hm(c.releaseFrom)}–${hm(c.releaseUntil)} with at least KRW ${Math.round((c.minValueKrw || 0) / 1e8) / 10}B traded: 1st buy at −${c.entryDropPct}% from the first price after release (P), each next step −${c.stepPct}% lower (${(c.weights || []).map((x) => Math.round(x * 100)).join("/")}%). The 3rd only after a rebound; without one, sell all at the 3rd price. Sell all at average +${c.tpPct}%, stop all at average −${c.stopFromAvgPct}% once all three are bought, time stop ${c.holdMaxMin} min after the first fill, close at ${hm(c.closeAt)}. Risky VIs (re-triggered, +${c.riskRunPct}% from the open, or under KRW ${Math.round((c.riskValueKrw || 0) / 1e8) / 10}B traded) get the 1st buy only, at half size. A separate 1-minute KRW 100M account from ①–③.`) : T(`거래대금 상위 종목의 1분봉으로 정적 VI(기준가 +${c.viPct ?? 10}%)를 추정했습니다. 해제가 ${hm(c.releaseFrom)}~${hm(c.releaseUntil)}이면 해제 직후 가격 P의 −${c.entryDropPct}%에 1차, 직전 매수가 −${c.stepPct}%마다 다음 차수, 평균가 +${c.tpPct}%에 전량 익절, 마지막 차수 −${c.stopPct}%에 전량 손절합니다. ${c.fillTimeoutMin}분 안에 1차가 안 잡히면 포기합니다. ①~③과 따로 운용하는 1분봉 1억 계좌입니다.`, `Static VIs (+${c.viPct ?? 10}% from the reference price) were estimated from 1-minute bars of the top stocks by value. If released ${hm(c.releaseFrom)}–${hm(c.releaseUntil)}: 1st buy at −${c.entryDropPct}% from the first price after release (P), each next buy −${c.stepPct}% below the previous fill, sell all at average +${c.tpPct}%, stop all at −${c.stopPct}% below the last fill, give up if the 1st buy is not hit within ${c.fillTimeoutMin} min. A separate 1-minute KRW 100M account from ①–③.`)}</div>
      <div class="table-wrap"><table class="data ss-trades" id="ssGrid"><thead><tr><th>${T("해제", "Release")}</th><th>${T("종목", "Stock")}</th><th>P</th><th>${T("매수", "Buys")}</th><th>${T("평균가", "Avg")}</th><th>${T("청산", "Exit")}</th><th>${T("손익", "P&L")}</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="7">${T("오늘은 조건에 맞는 매매가 없었습니다.", "No trade met the rule today.")}</td></tr>`}</tbody></table></div>
      ${other.length ? `<details class="ss-cmp-days"><summary>${T(`매매하지 않은 VI ${other.length}건`, `${other.length} VIs not traded`)}</summary><div class="ss-chips">${other.map((e) => `<span class="ss-chip" title="${T("발동", "trigger")} ${esc(e.trig)} · P ${num(e.P)}">${esc(e.name)} <small>${esc(e.rel)} · ${esc(GST[e.status] || e.status)}</small></span>`).join("")}</div></details>` : ""}
      <div class="legend-note">${T("행을 누르면 위 재생 차트가 그 종목·시각으로 옮겨갑니다(차트의 ▲▼ 표시는 대표 계좌 기준). 한 1분 봉 안에서는 저가에 먼저 닿았다고 보고, 새로 산 봉에서는 익절하지 않았습니다(보수적).", "Tap a row to move the replay chart to that stock and time (chart markers show the headline account). Within a bar the low is assumed first, and no take-profit on the bar of a new fill (conservative).")}</div>
    </section>`;
  }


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
      tr.map((t, k) => `<tr data-k="${k}"><td>${t.t}</td><td class="nm">${esc(t.name)}</td><td>${WIN[t.win] || t.win}</td><td>${esc(pat(t.patternName))}</td><td>${t.legs && t.legs.length > 1 ? t.legs.map((l, k) => `<span class="ss-leg">${k + 1}${T("차", "")} ${l.t} ${num(l.price)}</span>`).join("<br>") + `<br><small class="ss-mute">${T("평균", "avg")} ${num(Math.round(t.avg))}</small>` : num(t.entry) + (t.legs ? ` <small class="ss-mute">(${T("1차만", "1st only")})</small>` : "")}</td><td class="ss-mute">${num(t.stop0)} / ${num(t.t1)} / ${num(t.t2)}</td><td>${won(t.cost, false)}</td><td class="ss-ex">${t.exits.map((x) => `${x.t} ${EXIT[x.why] || x.why} ${num(x.price)}`).join("<br>")}</td><td class="${cls(t.pnl)}">${won(t.pnl)}<br><small>${pctS(t.ret)}</small></td></tr>`).join("") || `<tr><td colspan="9">${T("이 계좌는 거래가 없었습니다.", "No trades in this account.")}</td></tr>`}</tbody>`;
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
      if (t.legs) for (const [k, l] of t.legs.entries()) ev.push({ t: l.t, kind: "buy", leg: k + 1, tr: t, price: l.price, qty: l.qty });
      else ev.push({ t: t.t, kind: "buy", tr: t, price: t.entry, qty: t.qty });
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
          ? { time: tsOf(e.t), position: "belowBar", color: "#e5484d", shape: "arrowUp", text: e.leg ? `${T("매수", "Buy")}${e.leg}` : T("매수", "Buy") }
          : { time: tsOf(e.t), position: "aboveBar", color: e.pnl >= 0 ? "#16c784" : "#3e7bfa", shape: "arrowDown", text: EXIT[e.kind] || e.kind });
        mk.sort((x, y) => x.time - y.time);
        C.candles.setMarkers(mk);
        for (const l of C.plines) C.candles.removePriceLine(l);
        C.plines = [];
        const pos = holdingsAt(now).find((h) => h.tr.code === S.code);
        if (pos) {
          const pl = (price, color, title) => isFinite(price) && C.plines.push(C.candles.createPriceLine({ price, color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title }));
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
      ? `<li><span class="ss-mute">${e.t}</span> <b class="ss-up">${T("매수", "BUY")}${e.leg ? ` ${e.leg}${T("차", "")}` : ""}</b> ${esc(e.tr.name)} ${num(e.price)} × ${num(e.qty)} <span class="ss-mute">${esc(pat(e.tr.patternName))}</span></li>`
      : `<li><span class="ss-mute">${e.t}</span> <b class="${e.pnl >= 0 ? "ss-gn" : "ss-dn"}">${EXIT[e.kind] || e.kind}</b> ${esc(e.tr.name)} ${num(e.price)} × ${num(e.qty)} <span class="${cls(e.pnl)}">${won(e.pnl)}</span></li>`).join("") || `<li class="ss-mute">${T("아직 체결 없음", "No fills yet")}</li>`;
  }

  function holdingsAt(now) {
    const out = [];
    for (const t of trades()) {
      if (t.t > now) continue;
      let qty = t.legs ? t.legs.filter((l) => l.t <= now).reduce((a, l) => a + l.qty, 0) : t.qty, stop = t.stop0;
      if (t.legs && t.pattern !== "vi_grid") t.legs.forEach((l, k) => { if (l.t <= now && k > 0) stop = Math.max(stop, k === 1 ? t.legs[0].price : Math.ceil(t.avg)); });
      for (const x of t.exits) if (x.t <= now) { qty -= x.qty; if (x.why === "t1") stop = t.legs ? Math.max(stop, Math.ceil(t.avg)) : t.entry; }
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
