// 일일 단타 시뮬레이션 계산 (네트워크 없음 — 테스트 가능)
// 입력: 규칙, 그날 외국인 판단, 종목별 1분 봉 → 출력: 계좌별 결과·거래·원인 분석
// 브라우저(/scalp-sim/ 화면에서 날짜를 눌러 바로 계산)와 Node(scripts/daily-sim.mjs) 공용.
// 분석 엔진은 브라우저에선 window.Scalp, Node에선 setEngine()으로 넣어 줍니다.
let Scalp = typeof globalThis !== "undefined" ? globalThis.Scalp : null;
export function setEngine(e) { Scalp = e; }

const KST = 9 * 3600e3;
export const hmOf = (ts) => { const d = new Date(ts + KST); return d.getUTCHours() * 100 + d.getUTCMinutes(); };
export const minOf = (ts) => { const d = new Date(ts + KST); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const hm2min = (s) => (+String(s).slice(0, 2)) * 60 + (+String(s).slice(2, 4));
const fmtHm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

export const WIN_NAME = {
  morning: { ko: "아침", en: "Morning" },
  lunch: { ko: "점심", en: "Lunch" },
  afternoon: { ko: "오후", en: "Afternoon" },
};

// 외국인 판단: 09:30 순매수(억원) 부호
export function dayTypeOf(frg) {
  if (frg === null || frg === undefined || !isFinite(frg)) return null;
  return frg >= 0 ? "buy" : "sell";
}

// ② 외국인 수급 시작/정지 게이트 (규칙 v2)
// frgSeries: [[분(0~1439), 코스피 외국인 누적 순매수(억원)], ...] — 사이트 1분 수급 저장값
// 처음 상태: 매수일이면 '매매', 매도일이면 '정지'. 매 분마다 최근 lookback분 변화(d)로 판단:
//   매매 중 → d ≤ stopBelow 이거나 누적이 cumFloor 아래로 내려가면 '정지'(새 진입·추가 매수 금지, 보유분은 손절·목표대로)
//   정지 중 → d ≥ resumeAbove 이고 누적 ≥ 0 이면 다시 '매매'(매도일이라도 이때부터 시작)
export function buildGate(frgSeries, dayType, cfg) {
  if (!cfg || !Array.isArray(frgSeries) || frgSeries.length < 5) return null;
  const F = new Array(931).fill(undefined);
  for (const [m, v] of frgSeries) if (m >= 0 && m <= 930 && v !== null && v !== undefined && isFinite(v)) F[m] = v;
  for (let m = 1; m <= 930; m++) if (F[m] === undefined && F[m - 1] !== undefined) F[m] = F[m - 1];
  const lb = cfg.lookback || 10;
  let on = dayType === "buy";
  const gate = new Uint8Array(931 - 540);
  const log = [];
  for (let m = 540; m <= 930; m++) {
    const f = F[m], f0 = F[m - lb];
    if (f !== undefined && f0 !== undefined && m >= 555) {
      const d = f - f0;
      if (on && (d <= cfg.stopBelow || (cfg.cumFloor !== undefined && f < cfg.cumFloor))) { on = false; log.push({ t: fmtHm(m), on: false, d: Math.round(d), cum: Math.round(f) }); }
      else if (!on && d >= cfg.resumeAbove && f >= 0) { on = true; log.push({ t: fmtHm(m), on: true, d: Math.round(d), cum: Math.round(f) }); }
    }
    gate[m - 540] = on ? 1 : 0;
  }
  return { gate, log, init: dayType === "buy" };
}

// 구간 [from, to) 1분 봉의 거래대금·매수 우세 비율(틱 규칙)
export function flowStats(bars, from, to) {
  const a = hm2min(from), b = hm2min(to);
  const seg = bars.filter((x) => { const m = minOf(x.ts); return m >= a && m < b; });
  if (!seg.length) return null;
  let buy = 0, sell = 0, value = 0, vol = 0;
  const prevIdx = bars.indexOf(seg[0]) - 1;
  let prev = prevIdx >= 0 ? bars[prevIdx].c : seg[0].o;
  for (const x of seg) {
    if (x.c > prev) buy += x.v; else if (x.c < prev) sell += x.v; else { buy += x.v / 2; sell += x.v / 2; }
    prev = x.c; vol += x.v; value += x.v * x.c;
  }
  const chg = seg[0].o ? (seg.at(-1).c / seg[0].o - 1) * 100 : 0;
  return { vol, value, buyRatio: buy + sell ? buy / (buy + sell) : 0.5, chg };
}

// 시간대마다 "강한 매수세" 종목 고르기: 직전 구간 매수 우세 + 상승, 거래량 순 상위 N
export function pickStocks(stocks, win, rule) {
  const rows = [];
  for (const s of stocks) {
    const st = flowStats(s.bars, win.pick[0], win.pick[1]);
    if (!st || st.vol <= 0) continue;
    rows.push({ code: s.code, name: s.name, ...st });
  }
  return rows
    .filter((r) => r.buyRatio >= rule.pick.minBuyRatio && r.chg > 0)
    .sort((a, b) => b.vol - a.vol)
    .slice(0, rule.pick.top);
}

// 한 계좌(한 분봉) 시뮬레이션
export function runAccount({ stocks, picks, windows, tf, rule, lossLimitPct = null, gate = null, split = null }) {
  const gateOn = (m) => !gate || gate[m - 540] === 1;
  const W0 = split ? split.weights[0] : 1;
  const byCode = new Map(stocks.map((s) => [s.code, s]));
  const minuteIdx = new Map(); // code -> Map(minuteOfDay -> index)
  for (const s of stocks) {
    const m = new Map();
    s.bars.forEach((b, i) => m.set(minOf(b.ts), i));
    minuteIdx.set(s.code, m);
  }
  const fb = rule.feeBuyPct / 100, fs = rule.feeSellPct / 100;
  const closeMin = hm2min(rule.closeAt);
  const start = rule.capital;
  let cash = start;
  const open = new Map(); // code -> position
  const trades = [];
  const pending = []; // {code, at(min), sig, win}
  const addPend = []; // ③ 추가 매수 대기 {code, at, leg}
  const equity = [];
  let realized = 0;
  let halted = null;
  let maxPos = 0;

  // 시간대별 매매 대상
  const active = (m) => {
    const out = [];
    for (const w of windows) {
      const W = rule.windows[w];
      if (m >= hm2min(W.trade[0]) && m < hm2min(W.trade[1])) for (const p of picks[w] || []) out.push({ code: p.code, win: w });
    }
    return out;
  };

  const sellPart = (pos, qty, price, m, why) => {
    const gross = qty * price;
    const fee = gross * fs;
    cash += gross - fee;
    const costPart = pos.cost * (qty / pos.qty0);
    const pnl = gross - fee - costPart;
    pos.exits.push({ t: fmtHm(m), price, qty, why, pnl: Math.round(pnl) });
    pos.qty -= qty;
    pos.pnl += pnl;
    realized += pnl;
  };
  const closePos = (pos) => {
    open.delete(pos.code);
    pos.pnl = Math.round(pos.pnl);
    pos.ret = +(pos.pnl / pos.cost * 100).toFixed(2);
    trades.push(pos);
  };

  for (let m = 9 * 60; m <= 15 * 60 + 30; m++) {
    // 1) 대기 주문 체결 (신호 다음 1분 봉 시가)
    for (let k = pending.length - 1; k >= 0; k--) {
      const o = pending[k];
      if (o.at !== m) continue;
      pending.splice(k, 1);
      if (halted || open.has(o.code) || open.size >= rule.maxPositions || m >= closeMin) continue;
      if (!gateOn(m)) continue;
      const s = byCode.get(o.code); const i = minuteIdx.get(o.code).get(m);
      if (i === undefined) continue;
      const px = s.bars[i].o;
      const p = o.sig.plan;
      if (!(px > p.stop)) continue;
      const qty = Math.floor(Math.min(rule.perTrade * W0, cash / (1 + fb)) / px);
      if (qty <= 0) continue;
      const cost = qty * px * (1 + fb);
      cash -= cost;
      open.set(o.code, {
        code: o.code, name: s.name, tf, win: o.win, pattern: o.sig.id, patternName: o.sig.name, score: o.sig.finalScore,
        sigT: fmtHm(m - 1), t: fmtHm(m), entry: px, stop: p.stop, stop0: p.stop, t1: p.target1, t2: p.target2,
        riskPct: +p.riskPct.toFixed(2), qty, qty0: qty, cost: Math.round(cost), half: false, exits: [], pnl: 0,
        ...(split ? { legs: [{ t: fmtHm(m), price: px, qty }], avg: px, R: px - p.stop } : {}),
      });
      maxPos = Math.max(maxPos, open.size);
    }
    // 1-2) ③ 추가 매수 체결 (신호 다음 1분 봉 시가) — 1차 목표 전, 매매 시간·게이트 안에서만
    for (let k = addPend.length - 1; k >= 0; k--) {
      const o = addPend[k];
      if (o.at !== m) continue;
      addPend.splice(k, 1);
      const pos = open.get(o.code);
      if (!pos || pos.half || pos.legs.length !== o.leg - 1 || halted || m >= closeMin || !gateOn(m)) continue;
      const s = byCode.get(o.code); const i = minuteIdx.get(o.code).get(m);
      if (i === undefined) continue;
      const px = s.bars[i].o;
      if (!(px < pos.t1) || !(px > pos.stop)) continue;
      const qty = Math.floor(Math.min(rule.perTrade * split.weights[o.leg - 1], cash / (1 + fb)) / px);
      if (qty <= 0) continue;
      const cost = qty * px * (1 + fb);
      cash -= cost;
      pos.legs.push({ t: fmtHm(m), price: px, qty });
      pos.qty += qty; pos.qty0 += qty; pos.cost = Math.round(pos.cost + cost);
      pos.avg = pos.legs.reduce((a, l) => a + l.price * l.qty, 0) / pos.qty0;
      // 손절선 끌어올리기: 2차 후 = 1차 매수가(본전), 3차 후 = 평균 단가
      // split.raise: "be"(기본, 2차 후 본전·3차 후 평균단가) | "half"(2차 후 원래 손절과 본전의 중간, 3차 후 본전) | "none"
      const rz = split.raise || "be";
      if (rz === "be") pos.stop = Math.max(pos.stop, o.leg === 2 ? pos.legs[0].price : Math.ceil(pos.avg));
      else if (rz === "half") pos.stop = Math.max(pos.stop, o.leg === 2 ? Math.round((pos.stop0 + pos.legs[0].price) / 2) : pos.legs[0].price);
    }
    // 2) 보유 종목 청산 점검 (같은 봉에서 손절·목표가 함께 닿으면 손절 먼저 — 보수적)
    for (const pos of [...open.values()]) {
      const s = byCode.get(pos.code); const i = minuteIdx.get(pos.code).get(m);
      if (i === undefined) continue;
      const b = s.bars[i];
      if (b.l <= pos.stop) {
        const px = Math.min(pos.stop, b.o);
        sellPart(pos, pos.qty, px, m, pos.half || (pos.legs && pos.stop >= pos.legs[0].price) ? "breakeven" : "stop");
        closePos(pos); continue;
      }
      if (!pos.half && b.h >= pos.t1) {
        const q = Math.floor(pos.qty / 2);
        if (q > 0) sellPart(pos, q, pos.t1, m, "t1");
        pos.half = true; pos.stop = split ? Math.max(pos.stop, Math.ceil(pos.avg)) : pos.entry;
      }
      if (pos.half && b.h >= pos.t2 && pos.qty > 0) {
        sellPart(pos, pos.qty, pos.t2, m, "t2");
        closePos(pos); continue;
      }
      if (m >= closeMin && pos.qty > 0) {
        sellPart(pos, pos.qty, b.c, m, "time");
        closePos(pos);
      }
    }
    // 3) 평가금액
    let mv = 0;
    for (const pos of open.values()) {
      const s = byCode.get(pos.code); const idx = minuteIdx.get(pos.code);
      let i = idx.get(m); let mm = m;
      while (i === undefined && mm > 540) i = idx.get(--mm);
      mv += pos.qty * (i === undefined ? pos.entry : s.bars[i].c);
    }
    const eq = cash + mv;
    equity.push([fmtHm(m), Math.round(eq)]);
    if (lossLimitPct && !halted && eq - start <= -start * lossLimitPct / 100) halted = fmtHm(m);

    // 4) 신호 확인: 이 분에 tf 봉이 완성되는 종목만 (봉 끝 = 다음 분이 tf 배수)
    if (halted || m >= closeMin) continue;
    if ((m + 1) % tf !== 0) continue;
    if (!gateOn(m)) continue;
    // ③ 추가 매수 판단: tf 봉 마감가가 1차 매수가 + add2R·R(2차) / + add3R·R(3차) 위, 1차 목표 아래, 거래량이 최근 평균 이상
    if (split && m < closeMin - (split.lastAddBeforeMin || 0)) {
      for (const pos of open.values()) {
        if (pos.half || pos.legs.length >= split.weights.length || addPend.some((a) => a.code === pos.code)) continue;
        const s = byCode.get(pos.code); const i = minuteIdx.get(pos.code).get(m);
        if (i === undefined || i < tf * 2) continue;
        const c = s.bars[i].c;
        const need = pos.legs[0].price + (pos.legs.length === 1 ? split.add2R : split.add3R) * pos.R;
        if (!(c >= need && c < pos.t1)) continue;
        const vNow = s.bars.slice(i - tf + 1, i + 1).reduce((a, b) => a + b.v, 0);
        const n = split.volLookback || 10;
        const from = Math.max(0, i - tf * (n + 1) + 1), prev = s.bars.slice(from, i - tf + 1);
        const vAvg = prev.length ? prev.reduce((a, b) => a + b.v, 0) / (prev.length / tf) : 0;
        if (vAvg > 0 && vNow < (split.volMult || 1) * vAvg) continue;
        addPend.push({ code: pos.code, at: m + 1, leg: pos.legs.length + 1 });
      }
    }
    for (const { code, win } of active(m)) {
      if (open.has(code) || pending.some((p) => p.code === code)) continue;
      const s = byCode.get(code); const i = minuteIdx.get(code).get(m);
      if (i === undefined) continue;
      const r = Scalp.analyze(s.bars.slice(0, i + 1), { tf });
      if (!r.ok || !r.action || r.action.code !== "buy" || !r.best) continue;
      pending.push({ code, at: m + 1, sig: r.best, win });
    }
  }
  for (const pos of [...open.values()]) closePos(pos);

  const end = equity.length ? equity.at(-1)[1] : start;
  const wins = trades.filter((t) => t.pnl > 0);
  const gw = wins.reduce((a, t) => a + t.pnl, 0);
  const gl = -trades.filter((t) => t.pnl < 0).reduce((a, t) => a + t.pnl, 0);
  let peak = start, mdd = 0;
  for (const [, v] of equity) { peak = Math.max(peak, v); mdd = Math.min(mdd, v - peak); }
  return {
    tf, start, end, pnl: end - start, ret: +((end / start - 1) * 100).toFixed(2),
    trades: trades.length, wins: wins.length, winRate: trades.length ? +(wins.length / trades.length * 100).toFixed(1) : null,
    pf: gl > 0 ? +(gw / gl).toFixed(2) : null, mdd: Math.round(mdd), maxPos, halted,
    equity, list: trades.map(({ qty0, half, stop, R, ...t }) => ({ ...t, qty: qty0, ...(t.avg ? { avg: Math.round(t.avg * 100) / 100 } : {}) })),
  };
}

// ④ VI 분할매수(물타기) — 규칙 v3.2 (2026-12-20, 자동매매 프로그램 strategies.ViGrid 12-16 규칙에 맞춤)
// 1분 봉으로 정적 VI(기준가 ±viPct%)를 추정합니다. 기준가는 09:00 첫 봉 시가, VI가 나면 해제 봉 시가로 바뀝니다.
// 해제 = 발동 봉 + viReleaseMin분 뒤 첫 봉. 14:50 이후는 보지 않습니다. 상승 VI만 돌려줍니다.
// count = 그 종목에서 그날 추정한 VI(상승·하락)의 몇 번째인지(재발동 판별용), open = 09:00 첫 봉 시가.
export function findUpVI(bars, g) {
  const out = [];
  const B = bars.filter((b) => minOf(b.ts) >= 540);
  if (B.length < 30) return out;
  const pct = (g.viPct || 10) / 100, rel = g.viReleaseMin || 2;
  const open = B[0].o;
  let base = B[0].o, i = 1, cnt = 0;
  while (i < B.length) {
    const b = B[i], m = minOf(b.ts);
    if (m >= 14 * 60 + 50) break;
    const up = b.h >= base * (1 + pct), dn = b.l <= base * (1 - pct);
    if (up || dn) {
      let j = i + 1;
      while (j < B.length && minOf(B[j].ts) < m + rel) j++;
      if (j >= B.length) break;
      cnt++;
      if (up) out.push({ trig: m, rel: minOf(B[j].ts), base, P: B[j].o, count: cnt, open });
      base = B[j].o; i = j + 1; continue;
    }
    i++;
  }
  return out;
}

// VI 해제 봉 시가 P → 1차 P×(1−entryDropPct%), 다음 차수는 직전 차수 가격×(1−stepPct%). 닿으면 산다(지정가, 시가가 더 낮으면 시가).
// 프로그램 규칙(12-16)을 1분봉으로 옮긴 것:
//   대상: 해제 releaseFrom~releaseUntil, 해제 전까지 누적 거래대금 minValueKrw 이상, 종목당 하루 maxEntriesPerDay번(1차 체결 기준)
//   1차: 그 봉 시가가 이미 1차 가격×(1−lateEntryPct%)보다 낮으면 포기(이미 무너짐). fillTimeoutMin분 안에 안 잡히면 포기
//   2차~: 차수 가격 그리고 직전 체결가×(1−legMinDropPct%) 이하, 직전 체결 뒤 legGapMin분 이상
//   마지막 차수: 직전 체결 뒤 가격이 그 체결가 이상으로 한 번 올라온 뒤에만 산다. 반등 없이 마지막 차수 가격에 닿으면 사지 않고 전량 손절
//   위험 VI(재발동 count ≥ riskCount · 시가 대비 +riskRunPct% 이상 · 누적 거래대금 riskValueKrw 미만): 1차만, 1차 금액×riskFirstRatio. 1차 직전에 다시 판별
//   익절: 평균가×(1+tpPct%)에 전량(새로 산 봉에서는 익절 안 봄). 손절: 마지막 차수까지 산 뒤 평균가×(1−stopFromAvgPct%)에 전량
//   시간 손절: 첫 체결 뒤 holdMaxMin분. closeAt(15:10)에 남은 물량 정리
// 금액은 1회 perTrade(1,000만 원)를 weights(30·30·40%) 비율로 나눕니다(프로그램은 30·30·40만 원). 한 봉 안에서는 저가 먼저 본다(보수적).
export function runGrid({ stocks, rule, lossLimitPct = null }) {
  const g = rule.grid;
  const fb = rule.feeBuyPct / 100, fs = rule.feeSellPct / 100;
  const closeMin = hm2min(g.closeAt || rule.closeAt), from = hm2min(g.releaseFrom), until = hm2min(g.releaseUntil);
  const n0 = g.steps || 3;
  const w = g.weights && g.weights.length === n0 ? g.weights : new Array(n0).fill(1);
  const ws = w.reduce((a, x) => a + x, 0);
  const amt = w.map((x) => rule.perTrade * x / ws);
  const stopAvg = +(g.stopFromAvgPct || 0), holdMax = +(g.holdMaxMin || 0), minVal = +(g.minValueKrw || 0);
  const maxEnt = +(g.maxEntriesPerDay || 0), lateP = +(g.lateEntryPct || 0), legDrop = +(g.legMinDropPct || 0), legGap = +(g.legGapMin || 0);
  const r2 = (x) => Math.round(x * 100) / 100;
  const start = rule.capital;
  let cash = start;
  const barAt = new Map();
  const valAt = new Map();   // 종목별 [분] → 그 분까지 누적 거래대금(원, 봉 거래량×종가 합)
  const evAt = new Map();
  const events = [];
  const entries = new Map();
  for (const s of stocks) {
    const mm = new Map();
    const cv = new Float64Array(931);
    let cum = 0, last = 0;
    for (const b of s.bars) {
      const m = minOf(b.ts);
      mm.set(m, b);
      if (m > 930) continue;
      for (let k = last + 1; k < m; k++) cv[k] = cum;
      cum += (b.v || 0) * b.c; cv[m] = cum; last = m;
    }
    for (let k = last + 1; k <= 930; k++) cv[k] = cum;
    barAt.set(s.code, mm); valAt.set(s.code, cv);
    for (const v of findUpVI(s.bars, g)) {
      const e = { code: s.code, name: s.name, trig: fmtHm(v.trig), rel: fmtHm(v.rel), P: v.P, count: v.count, open: v.open, status: v.rel < from ? "early" : v.rel > until ? "late" : "wait" };
      events.push(e);
      if (e.status === "wait") { if (!evAt.has(v.rel)) evAt.set(v.rel, []); evAt.get(v.rel).push(e); }
    }
  }
  events.sort((a, b) => a.rel.localeCompare(b.rel) || a.code.localeCompare(b.code));
  const valBefore = (code, m) => valAt.get(code)[Math.max(0, Math.min(930, m - 1))];
  const riskOf = (e, px, val) => {
    const r = [];
    if (g.riskCount && e.count >= g.riskCount) r.push("count");
    if (g.riskRunPct && e.open > 0 && (px / e.open - 1) * 100 >= g.riskRunPct) r.push("run");
    if (g.riskValueKrw && val < g.riskValueKrw) r.push("value");
    return r;
  };
  const levelsOf = (P, n) => {
    const lv = [P * (1 - g.entryDropPct / 100)];
    for (let k = 1; k < n; k++) lv.push(lv[k - 1] * (1 - g.stepPct / 100));
    return lv.map(r2);
  };
  const plannedStop = (p) => {
    if (stopAvg > 0) {
      let q = 0, c = 0;
      for (let k = 0; k < p.n; k++) { const a = p.amts[k]; c += a; q += a / p.levels[k]; }
      return r2(c / q * (1 - stopAvg / 100));
    }
    return r2(p.levels[p.n - 1] * (1 - g.stopPct / 100));
  };
  const setPlan = (p, risk) => {
    p.risk = risk;
    p.n = risk.length ? 1 : n0;
    p.amts = risk.length ? [amt[0] * (g.riskFirstRatio || 0.5)] : amt.slice();
    p.levels = levelsOf(p.vi.P, p.n);
    p.stop0 = plannedStop(p);
  };
  const plans = new Map();
  const trades = [], equity = [];
  let maxPos = 0, halted = null;
  const held = () => { let k = 0; for (const p of plans.values()) if (p.legs.length) k++; return k; };
  const closeAll = (p, m, price, why) => {
    const gross = p.qty * price, fee = gross * fs;
    cash += gross - fee;
    const pnl = gross - fee - p.cost;
    p.exits.push({ t: fmtHm(m), price: r2(price), qty: p.qty, why, pnl: Math.round(pnl) });
    p.pnl = Math.round(pnl); p.ret = +(pnl / p.cost * 100).toFixed(2); p.cost = Math.round(p.cost);
    p.ev.status = why; p.ev.pnl = p.pnl;
    plans.delete(p.code); trades.push(p);
  };
  const buy = (p, m, px) => {
    const qty = Math.floor(Math.min(p.amts[p.legs.length], cash / (1 + fb)) / px);
    if (qty <= 0) return false;
    const cost = qty * px * (1 + fb);
    cash -= cost;
    p.legs.push({ t: fmtHm(m), price: r2(px), qty });
    p.qty += qty; p.qty0 += qty; p.cost += cost; p.lastM = m;
    p.avg = p.legs.reduce((a, l) => a + l.price * l.qty, 0) / p.qty0;
    p.t1 = r2(p.avg * (1 + g.tpPct / 100));
    if (p.legs.length >= p.n && stopAvg > 0) p.stop0 = r2(p.avg * (1 - stopAvg / 100));
    maxPos = Math.max(maxPos, held());
    return true;
  };
  for (let m = 540; m <= 930; m++) {
    for (const e of evAt.get(m) || []) {
      if (halted || m >= closeMin) { e.status = "skip"; continue; }
      if (plans.has(e.code)) { e.status = "busy"; continue; }
      if (maxEnt && (entries.get(e.code) || 0) >= maxEnt) { e.status = "maxed"; continue; }
      const val = valBefore(e.code, m);
      if (minVal && val < minVal) { e.status = "lowvalue"; continue; }
      const p = {
        code: e.code, name: e.name, tf: 1, win: "vi", pattern: "vi_grid", patternName: "VI 분할매수",
        vi: { trig: e.trig, rel: e.rel, P: e.P }, legs: [], qty: 0, qty0: 0, cost: 0, exits: [], pnl: 0, startM: m, ev: e, rebound: false,
      };
      setPlan(p, riskOf(e, e.P, val));
      plans.set(e.code, p);
    }
    for (const p of [...plans.values()]) {
      const b = barAt.get(p.code).get(m);
      if (!b) continue;
      if (!p.legs.length) {
        if (m - p.startM >= g.fillTimeoutMin || m >= closeMin || halted) { p.ev.status = "nofill"; plans.delete(p.code); continue; }
        if (b.l > p.levels[0]) continue;
        if (held() >= rule.maxPositions) continue;
        if (lateP && b.o < p.levels[0] * (1 - lateP / 100)) { p.ev.status = "collapsed"; plans.delete(p.code); continue; }
        const px = Math.min(p.levels[0], b.o);
        setPlan(p, riskOf(p.ev, px, valBefore(p.code, m)));   // 1차 직전에 위험 VI 다시 판별 (거래대금은 늘어남)
        if (!buy(p, m, px)) continue;
        p.firstM = m;
        entries.set(p.code, (entries.get(p.code) || 0) + 1);
        if (p.legs.length >= p.n && b.l <= p.stop0) { closeAll(p, m, Math.min(p.stop0, b.o), "grid_stop"); continue; }
        if (m >= closeMin) closeAll(p, m, b.c, "grid_close");
        continue;
      }
      // 보유 중: 마감 → 시간 손절 → (저가 먼저) 손절·반등 없음 손절·다음 차수 → 익절
      if (m >= closeMin) { closeAll(p, m, b.o, "grid_close"); continue; }
      if (holdMax && m - p.firstM >= holdMax) { closeAll(p, m, b.o, "grid_time"); continue; }
      if (p.legs.length >= p.n && b.l <= p.stop0) { closeAll(p, m, Math.min(p.stop0, b.o), "grid_stop"); continue; }
      let newFill = false;
      if (p.legs.length < p.n && !halted) {
        const k = p.legs.length, last = p.legs[k - 1].price;
        const trig = Math.min(p.levels[k], legDrop ? last * (1 - legDrop / 100) : Infinity);
        const isLast = k === p.n - 1 && g.reboundLast;
        if (b.l <= trig) {
          if (isLast && !p.rebound) { p.noRebound = true; closeAll(p, m, Math.min(trig, b.o), "grid_stop"); continue; }
          if (m - p.lastM >= legGap) newFill = buy(p, m, Math.min(trig, b.o));
        }
        if (!newFill && isLast && m > p.lastM && b.h >= last) p.rebound = true;
        if (newFill && p.legs.length >= p.n && b.l <= p.stop0) { closeAll(p, m, Math.min(p.stop0, b.o), "grid_stop"); continue; }
      }
      if (!newFill && b.h >= p.t1) { closeAll(p, m, p.t1, "grid_tp"); continue; }
    }
    let mv = 0;
    for (const p of plans.values()) {
      if (!p.qty) continue;
      const mm = barAt.get(p.code);
      let k = m, b;
      while (!(b = mm.get(k)) && k > 540) k--;
      mv += p.qty * (b ? b.c : p.legs[0].price);
    }
    const eq = cash + mv;
    equity.push([fmtHm(m), Math.round(eq)]);
    if (lossLimitPct && !halted && eq - start <= -start * lossLimitPct / 100) halted = fmtHm(m);
  }
  for (const p of [...plans.values()]) {
    if (!p.qty) { p.ev.status = "nofill"; plans.delete(p.code); continue; }
    const mm = [...barAt.get(p.code).entries()].filter(([k]) => k <= 930).sort((a, b) => a[0] - b[0]);
    const last = mm.at(-1);
    closeAll(p, last ? last[0] : 930, last ? last[1].c : p.legs.at(-1).price, "grid_close");
  }
  for (const e of events) if (e.status === "wait") e.status = "nofill";
  const end = equity.length ? equity.at(-1)[1] : start;
  const wins = trades.filter((t) => t.pnl > 0);
  const gw = wins.reduce((a, t) => a + t.pnl, 0);
  const gl = -trades.filter((t) => t.pnl < 0).reduce((a, t) => a + t.pnl, 0);
  let peak = start, mdd = 0;
  for (const [, v] of equity) { peak = Math.max(peak, v); mdd = Math.min(mdd, v - peak); }
  trades.sort((a, b) => a.legs[0].t.localeCompare(b.legs[0].t));
  return {
    tf: 1, start, end, pnl: end - start, ret: +((end / start - 1) * 100).toFixed(2),
    trades: trades.length, wins: wins.length, winRate: trades.length ? +(wins.length / trades.length * 100).toFixed(1) : null,
    pf: gl > 0 ? +(gw / gl).toFixed(2) : null, mdd: Math.round(mdd), maxPos, halted, equity,
    list: trades.map(({ startM, ev, qty, qty0, avg, amts, lastM, firstM, rebound, n, levels, ...t }) => ({ ...t, levels, t: t.legs[0].t, entry: t.legs[0].price, qty: qty0, avg: r2(avg) })),
    events,
  };
}

// 묶음 통계
function groupBy(list, key) {
  const m = new Map();
  for (const t of list) {
    const k = key(t);
    const g = m.get(k) || { key: k, n: 0, win: 0, pnl: 0 };
    g.n++; if (t.pnl > 0) g.win++; g.pnl += t.pnl;
    m.set(k, g);
  }
  return [...m.values()].map((g) => ({ ...g, pnl: Math.round(g.pnl), winRate: +(g.win / g.n * 100).toFixed(1) })).sort((a, b) => b.pnl - a.pnl);
}

const won = (v) => {
  const s = v < 0 ? "−" : "+";
  const a = Math.abs(v);
  if (a >= 1e8) return s + (a / 1e8).toFixed(2) + "억원";
  if (a >= 1e4) return s + Math.round(a / 1e4).toLocaleString("ko-KR") + "만원";
  return s + Math.round(a).toLocaleString("ko-KR") + "원";
};
const wonEn = (v) => (v < 0 ? "−" : "+") + "KRW " + (Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toFixed(2) + "M" : Math.round(Math.abs(v)).toLocaleString("en-US"));
export const PAT_EN = { "페이크 이탈": "Fake breakdown", "진짜 지지": "True support", "장대 윗꼬리": "Long upper wick", "시초가 범위 돌파": "Opening range breakout", "이평선 눌림": "MA pullback", "전고 돌파": "Prior-high breakout", "전고 재돌파": "Prior-high re-break" };
const pe = (k) => PAT_EN[k] || k;
const pct = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}%`;
const EXIT = { stop: { ko: "손절", en: "stop" }, breakeven: { ko: "본전 청산", en: "breakeven" }, t1: { ko: "1차 익절", en: "target 1" }, t2: { ko: "2차 익절", en: "target 2" }, time: { ko: "15:20 정리", en: "15:20 close" }, grid_tp: { ko: "VI 익절", en: "VI take profit" }, grid_stop: { ko: "VI 손절", en: "VI stop" }, grid_time: { ko: "VI 시간 손절", en: "VI time stop" }, grid_close: { ko: "VI 마감 정리", en: "VI close-out" } };

// 원인·법칙 설명 (자동 생성, 한/영)
export function explain({ dayType, frg, market, accounts, whatIf, windows, tfs, capital = 1e8, ruleLine = null }) {
  const ko = { result: [], cause: [], law: [] }, en = { result: [], cause: [], law: [] };
  const wn = windows.map((w) => WIN_NAME[w].ko).join("·"), wnE = windows.map((w) => WIN_NAME[w].en).join(", ");
  const frgTxt = frg === null ? "자료 없음" : `${frg >= 0 ? "+" : "−"}${Math.abs(Math.round(frg)).toLocaleString("ko-KR")}억원`;
  const frgEn = frg === null ? "n/a" : `${frg >= 0 ? "+" : "−"}KRW ${(Math.abs(frg) / 10).toFixed(1)}B`;
  if (ruleLine) { ko.law.push(`적용 규칙: ${ruleLine.ko} (09:30 코스피 외국인 순매수 ${frgTxt} → ${dayType === "buy" ? "매수세 강한 날" : "매도세 강한 날"}, ①~③에만 적용).`); en.law.push(`Rule applied: ${ruleLine.en} (KOSPI foreign net at 09:30 ${frgEn} → ${dayType === "buy" ? "strong-buy day" : "strong-sell day"}, used by ①–③ only).`); }
  else ko.law.push(`적용 규칙: 09:30 코스피 외국인 순매수 ${frgTxt} → ${dayType === "buy" ? "매수세 강한 날" : "매도세 강한 날"} → ${wn} 시간대, ${tfs.join("/")}분봉.`);
  if (!ruleLine) en.law.push(`Rule applied: KOSPI foreign net at 09:30 ${frgEn} → ${dayType === "buy" ? "strong-buy day" : "strong-sell day"} → ${wnE} window(s), ${tfs.join("/")}-minute bars.`);

  for (const a of accounts) {
    ko.result.push(`${a.tf}분봉 계좌: 1억 → ${(a.end / 1e8).toFixed(4)}억 (${won(a.pnl)}, ${a.ret >= 0 ? "+" : ""}${a.ret}%) · 거래 ${a.trades}건 · 승률 ${a.winRate ?? "-"}% · 최대 낙폭 ${won(a.mdd)}`);
    en.result.push(`${a.tf}-min account: KRW 100M → ${(a.end / 1e6).toFixed(1)}M (${wonEn(a.pnl)}, ${a.ret >= 0 ? "+" : ""}${a.ret}%) · ${a.trades} trades · win rate ${a.winRate ?? "-"}% · max drawdown ${wonEn(a.mdd)}`);
  }
  if (market && market.kospi !== null && market.kospi !== undefined) {
    ko.cause.push(`시장: 코스피 ${pct(market.kospi)}, 코스닥 ${pct(market.kosdaq ?? 0)}${market.frgClose !== null && market.frgClose !== undefined ? `, 외국인 마감 순매수 ${market.frgClose >= 0 ? "+" : "−"}${Math.abs(Math.round(market.frgClose)).toLocaleString("ko-KR")}억원` : ""}.`);
    en.cause.push(`Market: KOSPI ${pct(market.kospi)}, KOSDAQ ${pct(market.kosdaq ?? 0)}${market.frgClose !== null && market.frgClose !== undefined ? `, foreign net at close ${market.frgClose >= 0 ? "+" : "−"}KRW ${(Math.abs(market.frgClose) / 10).toFixed(1)}B` : ""}.`);
    if (frg !== null && market.frgClose !== null && market.frgClose !== undefined && Math.sign(frg) !== Math.sign(market.frgClose)) {
      ko.cause.push(`09:30 판단(${frg >= 0 ? "매수" : "매도"})과 마감 외국인 방향(${market.frgClose >= 0 ? "매수" : "매도"})이 달랐습니다. 장중에 외국인 방향이 바뀐 날입니다.`);
      en.cause.push(`The 09:30 call (${frg >= 0 ? "buy" : "sell"}) and the closing foreign direction (${market.frgClose >= 0 ? "buy" : "sell"}) disagreed — foreigners switched sides intraday.`);
    }
  }
  const all = accounts.flatMap((a) => a.list);
  if (!all.length) {
    ko.cause.push("규칙에 맞는 진입 신호가 없어 거래하지 않았습니다. 돈을 잃지 않은 것도 결과입니다.");
    en.cause.push("No entry matched the rules, so nothing was traded. Not losing money is also a result.");
    return { ko, en };
  }
  const pat = groupBy(all, (t) => t.patternName);
  const win = groupBy(all, (t) => t.win);
  const ex = groupBy(all, (t) => t.exits.at(-1)?.why || "time");
  const best = pat[0], worst = pat.at(-1);
  if (best && best.pnl > 0) { ko.cause.push(`가장 많이 번 패턴: ${best.key} (${best.n}건, 승률 ${best.winRate}%, ${won(best.pnl)}).`); en.cause.push(`Best pattern: ${pe(best.key)} (${best.n} trades, win rate ${best.winRate}%, ${wonEn(best.pnl)}).`); }
  if (worst && worst.pnl < 0) { ko.cause.push(`가장 많이 잃은 패턴: ${worst.key} (${worst.n}건, 승률 ${worst.winRate}%, ${won(worst.pnl)}).`); en.cause.push(`Worst pattern: ${pe(worst.key)} (${worst.n} trades, win rate ${worst.winRate}%, ${wonEn(worst.pnl)}).`); }
  if (win.length > 1) {
    ko.cause.push("시간대별: " + win.map((g) => `${WIN_NAME[g.key].ko} ${g.n}건 ${won(g.pnl)}`).join(" · ") + ".");
    en.cause.push("By window: " + win.map((g) => `${WIN_NAME[g.key].en} ${g.n} trades ${wonEn(g.pnl)}`).join(" · ") + ".");
  }
  const stops = all.filter((t) => t.exits.length === 1 && (t.exits[0].why === "stop" || t.exits[0].why === "grid_stop")).length;
  const share = Math.round(stops / all.length * 100);
  ko.cause.push(`청산 방식: ` + ex.map((g) => `${EXIT[g.key]?.ko || g.key} ${g.n}건`).join(" · ") + `. 1차 목표 전에 손절된 거래 ${share}%.`);
  en.cause.push(`Exits: ` + ex.map((g) => `${EXIT[g.key]?.en || g.key} ${g.n}`).join(" · ") + `. ${share}% were stopped out before target 1.`);
  const big = [...all].sort((a, b) => b.pnl - a.pnl);
  if (big[0].pnl > 0) { ko.cause.push(`최대 수익 거래: ${big[0].t} ${big[0].name} ${big[0].patternName} ${won(big[0].pnl)}.`); en.cause.push(`Biggest winner: ${big[0].t} ${big[0].name} ${pe(big[0].patternName)} ${wonEn(big[0].pnl)}.`); }
  if (big.at(-1).pnl < 0) { ko.cause.push(`최대 손실 거래: ${big.at(-1).t} ${big.at(-1).name} ${big.at(-1).patternName} ${won(big.at(-1).pnl)}.`); en.cause.push(`Biggest loser: ${big.at(-1).t} ${big.at(-1).name} ${pe(big.at(-1).patternName)} ${wonEn(big.at(-1).pnl)}.`); }

  // 법칙(오늘 데이터가 말해 주는 것)
  if (share >= 50) { ko.law.push(`손절이 절반을 넘었습니다(${share}%). 손절 폭이 짧은 신호가 장중 흔들림에 걸리는 패턴 — 손절 폭 기준 보완 후보.`); en.law.push(`More than half were stopped out (${share}%). Tight stops got shaken out — candidate rule tweak: minimum stop width.`); }
  const tight = all.filter((t) => t.riskPct < 1), tightPnl = tight.reduce((a, t) => a + t.pnl, 0);
  if (tight.length >= 3 && tightPnl < 0) { ko.law.push(`손절 폭 1% 미만 거래 ${tight.length}건이 ${won(tightPnl)}. 너무 짧은 손절은 오늘도 불리했습니다.`); en.law.push(`${tight.length} trades with stops under 1% lost ${wonEn(tightPnl)}. Very tight stops hurt again.`); }
  if (accounts.length > 1) {
    const ord = [...accounts].sort((a, b) => b.pnl - a.pnl);
    ko.law.push(`오늘은 ${ord[0].tf}분봉이 가장 좋았고(${won(ord[0].pnl)}), ${ord.at(-1).tf}분봉이 가장 ${ord.at(-1).pnl < 0 ? "나빴습니다" : "낮았습니다"}(${won(ord.at(-1).pnl)}).`);
    en.law.push(`Today the ${ord[0].tf}-minute account did best (${wonEn(ord[0].pnl)}) and the ${ord.at(-1).tf}-minute account ${ord.at(-1).pnl < 0 ? "worst" : "lowest"} (${wonEn(ord.at(-1).pnl)}).`);
  }
  for (const w of whatIf || []) {
    const a = accounts.find((x) => x.tf === w.tf);
    if (!a || w.pnl === a.pnl) continue;
    ko.law.push(`가정: 하루 손실 한도 −${w.limitPct}%(${won(-capital * w.limitPct / 100)})를 뒀다면 ${w.tf}분봉 ${won(a.pnl)} → ${won(w.pnl)}${w.halted ? ` (${w.halted} 매매 중지)` : ""}.`);
    en.law.push(`What if: with a −${w.limitPct}% daily loss limit the ${w.tf}-min account would be ${wonEn(a.pnl)} → ${wonEn(w.pnl)}${w.halted ? ` (stopped at ${w.halted})` : ""}.`);
  }
  return { ko, en, byPattern: pat, byWindow: win, byExit: ex };
}

// 하루 전체 실행
// 규칙 v2부터 같은 날을 여러 규칙(variants)으로 함께 돌려 비교합니다.
//   r1 = ① 기본(09:30 외국인 판단으로 시간대·분봉 결정)
//   r2 = ② + 외국인 수급 시작/정지 게이트
//   r3 = ③ + 3분할 매수
//   r4 = ④ VI 분할매수(물타기, v3) — runGrid
// 화면·글에 보여 주는 대표 결과(accounts·trades·explain)는 rule.primary 규칙입니다.
// fixedPicks: 지난 날짜를 다시 돌릴 때 그날 저장된 종목 후보를 그대로 쓰기 위한 값(시간대별 [{code,...}])
export function simulateDay({ date, rule, frg, frgSource, market, stocks, frgSeries = null, fixedPicks = null }) {
  const dayType = dayTypeOf(frg) || "sell";
  const vdefs = rule.variants || { r1: { gate: false, split: false } };
  const primary = vdefs[rule.primary] ? rule.primary : Object.keys(vdefs)[0];
  const G = buildGate(frgSeries, dayType, rule.gate);
  const have = new Set(stocks.map((s) => s.code));
  const picks = {};
  for (const w of Object.keys(rule.windows)) {
    if (fixedPicks && Array.isArray(fixedPicks[w])) picks[w] = fixedPicks[w].filter((p) => have.has(p.code));
    else picks[w] = pickStocks(stocks, rule.windows[w], rule);
  }
  const planOf = (v) => (v.gate && G && rule.plans.gated) ? rule.plans.gated : rule.plans[dayType];
  const runs = {};
  for (const [id, v] of Object.entries(vdefs)) {
    if (v.grid) {   // ④ VI 분할매수: 시간대·외국인 판단과 상관없이 거래대금 상위 종목 전체의 VI를 1분 봉으로 봄
      if (rule.grid) runs[id] = { plan: { windows: [], tfs: [1] }, opt: {}, grid: true, accounts: [runGrid({ stocks, rule })] };
      continue;
    }
    const plan = planOf(v);
    const opt = { gate: v.gate && G ? G.gate : null, split: v.split ? rule.split : null };
    runs[id] = { plan, opt, accounts: plan.tfs.map((tf) => runAccount({ stocks, picks, windows: plan.windows, tf, rule, ...opt })) };
  }
  const P = runs[primary];
  const plan = P.plan, accounts = P.accounts;
  const whatIf = !rule.whatIfLossLimitPct ? []
    : P.grid ? [(() => { const r = runGrid({ stocks, rule, lossLimitPct: rule.whatIfLossLimitPct }); return { tf: 1, limitPct: rule.whatIfLossLimitPct, pnl: r.pnl, ret: r.ret, trades: r.trades, halted: r.halted }; })()]
    : plan.tfs.map((tf) => { const r = runAccount({ stocks, picks, windows: plan.windows, tf, rule, lossLimitPct: rule.whatIfLossLimitPct, ...P.opt }); return { tf, limitPct: rule.whatIfLossLimitPct, pnl: r.pnl, ret: r.ret, trades: r.trades, halted: r.halted }; })
    ;
  const ruleLine = P.grid ? { ko: `${vdefs[primary].ko || primary} — 시간대·외국인 판단과 상관없이 거래대금 상위 종목의 상승 VI 해제 뒤 3분할 매수, 1분봉`, en: `${vdefs[primary].en || primary} — 3-split buys after upward VI releases in the top stocks by value, regardless of windows or the foreign-flow call, 1-minute bars` } : null;
  const ex = explain({ dayType, frg, market, accounts, whatIf, windows: plan.windows, tfs: plan.tfs, capital: rule.capital, ruleLine });
  const summ = (a) => ({ tf: a.tf, pnl: a.pnl, ret: a.ret, trades: a.trades, winRate: a.winRate, pf: a.pf, mdd: a.mdd });
  const GR = Object.entries(runs).find(([, r]) => r.grid);
  if (GR) {
    const a = GR[1].accounts[0], ev = a.events, inWin = ev.filter((e) => e.status !== "early" && e.status !== "late").length;
    const nm = vdefs[GR[0]].ko || GR[0], nmE = vdefs[GR[0]].en || GR[0];
    const stops = a.list.filter((t) => t.exits.at(-1)?.why === "grid_stop").length;
    ex.ko.cause.push(`${nm}: 거래대금 상위 종목에서 추정한 상승 VI ${ev.length}건, 그중 ${rule.grid.releaseFrom.slice(0, 2)}:${rule.grid.releaseFrom.slice(2)}~${rule.grid.releaseUntil.slice(0, 2)}:${rule.grid.releaseUntil.slice(2)} 해제 ${inWin}건 → 매매 ${a.trades}건${a.trades ? ` (승률 ${a.winRate}%, 손절 ${stops}건)` : ""}, ${won(a.pnl)}.`);
    ex.en.cause.push(`${nmE}: ${ev.length} estimated upward VIs among the top stocks by value, ${inWin} released ${rule.grid.releaseFrom.slice(0, 2)}:${rule.grid.releaseFrom.slice(2)}–${rule.grid.releaseUntil.slice(0, 2)}:${rule.grid.releaseUntil.slice(2)} → ${a.trades} trades${a.trades ? ` (win rate ${a.winRate}%, ${stops} stopped)` : ""}, ${wonEn(a.pnl)}.`);
  }
  const variants = Object.fromEntries(Object.entries(runs).map(([id, r]) => [id, { windows: r.plan.windows, tfs: r.plan.tfs, accounts: r.accounts.map(summ) }]));
  // 규칙별 비교 한 줄 (같은 분봉끼리)
  const ids = Object.keys(runs);
  if (ids.length > 1) {
    const vn = (id) => (vdefs[id].ko || id);
    const vnE = (id) => (vdefs[id].en || id);
    for (const tf of [1, 3, 5]) {
      const row = ids.map((id) => [id, runs[id].accounts.find((a) => a.tf === tf)]).filter((x) => x[1]);
      if (row.length < 2) continue;
      ex.ko.law.push(`규칙별 ${tf}분봉: ` + row.map(([id, a]) => `${vn(id)} ${won(a.pnl)}`).join(" · ") + ".");
      ex.en.law.push(`By rule, ${tf}-min: ` + row.map(([id, a]) => `${vnE(id)} ${wonEn(a.pnl)}`).join(" · ") + ".");
    }
  }
  if (G) {
    const offs = [];
    let cur = null;
    for (let m = 555; m <= 920; m++) {
      const on = G.gate[m - 540] === 1;
      if (!on && !cur) cur = { from: fmtHm(m) };
      if (on && cur) { cur.to = fmtHm(m); offs.push(cur); cur = null; }
    }
    if (cur) { cur.to = "15:20"; offs.push(cur); }
    if (offs.length) {
      ex.ko.cause.push(`외국인 수급 정지 구간(② 규칙): ${offs.map((o) => `${o.from}~${o.to}`).join(", ")}. 이 동안 새 진입·추가 매수를 하지 않았습니다.`);
      ex.en.cause.push(`Foreign-flow pause (rule ②): ${offs.map((o) => `${o.from}–${o.to}`).join(", ")}. No new entries or adds during these periods.`);
    } else {
      ex.ko.cause.push("외국인 수급 정지 구간(② 규칙): 없음 — 하루 종일 매매 가능 상태였습니다.");
      ex.en.cause.push("Foreign-flow pause (rule ②): none — trading stayed on all day.");
    }
  }

  // 재생용 1분 봉: 모든 규칙에서 거래한 종목 + 고른 종목 중 상위 몇 개
  const used = new Set(Object.values(runs).flatMap((r) => r.accounts.flatMap((a) => a.list.map((t) => t.code))));
  for (const w of plan.windows) (picks[w] || []).slice(0, 3).forEach((p) => used.add(p.code));
  const bars = {};
  for (const s of stocks) {
    if (!used.has(s.code)) continue;
    bars[s.code] = { name: s.name, b: s.bars.filter((b) => { const m = minOf(b.ts); return m >= 540 && m <= 930; }).map((b) => [fmtHm(minOf(b.ts)), b.o, b.h, b.l, b.c, b.v]) };
  }
  return {
    date, ruleVersion: rule.version, primary, dayType, frg, frgSource, market,
    plan: { windows: plan.windows.map((w) => ({ id: w, ...rule.windows[w] })), tfs: plan.tfs },
    params: { capital: rule.capital, perTrade: rule.perTrade, maxPositions: rule.maxPositions, closeAt: rule.closeAt, feeBuyPct: rule.feeBuyPct, feeSellPct: rule.feeSellPct, split: vdefs[primary].split ? rule.split : null },
    picks: Object.fromEntries(Object.entries(picks).filter(([w]) => Object.values(runs).some((r) => r.plan.windows.includes(w))).map(([w, l]) => [w, l.map((p) => ({ code: p.code, name: p.name, vol: p.vol, buyRatio: +(+p.buyRatio).toFixed(3), chg: +(+p.chg).toFixed(2) }))])),
    accounts: accounts.map(({ list, events, ...a }) => ({ ...a, trades: a.trades })),
    trades: accounts.flatMap((a) => a.list),
    variants,
    gate: G ? { init: G.init, log: G.log, cfg: rule.gate } : null,
    grid: GR ? { id: GR[0], cfg: rule.grid, events: GR[1].accounts[0].events, trades: GR[1].accounts[0].list } : null,
    whatIf,
    explain: { ko: ex.ko, en: ex.en },
    stats: { byPattern: ex.byPattern || [], byWindow: ex.byWindow || [], byExit: ex.byExit || [] },
    bars,
    universe: stocks.length,
  };
}
