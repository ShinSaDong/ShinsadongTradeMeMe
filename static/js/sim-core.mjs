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
export function runAccount({ stocks, picks, windows, tf, rule, lossLimitPct = null }) {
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
      const s = byCode.get(o.code); const i = minuteIdx.get(o.code).get(m);
      if (i === undefined) continue;
      const px = s.bars[i].o;
      const p = o.sig.plan;
      if (!(px > p.stop)) continue;
      const qty = Math.floor(Math.min(rule.perTrade, cash / (1 + fb)) / px);
      if (qty <= 0) continue;
      const cost = qty * px * (1 + fb);
      cash -= cost;
      open.set(o.code, {
        code: o.code, name: s.name, tf, win: o.win, pattern: o.sig.id, patternName: o.sig.name, score: o.sig.finalScore,
        sigT: fmtHm(m - 1), t: fmtHm(m), entry: px, stop: p.stop, stop0: p.stop, t1: p.target1, t2: p.target2,
        riskPct: +p.riskPct.toFixed(2), qty, qty0: qty, cost: Math.round(cost), half: false, exits: [], pnl: 0,
      });
      maxPos = Math.max(maxPos, open.size);
    }
    // 2) 보유 종목 청산 점검 (같은 봉에서 손절·목표가 함께 닿으면 손절 먼저 — 보수적)
    for (const pos of [...open.values()]) {
      const s = byCode.get(pos.code); const i = minuteIdx.get(pos.code).get(m);
      if (i === undefined) continue;
      const b = s.bars[i];
      if (b.l <= pos.stop) {
        const px = Math.min(pos.stop, b.o);
        sellPart(pos, pos.qty, px, m, pos.half ? "breakeven" : "stop");
        closePos(pos); continue;
      }
      if (!pos.half && b.h >= pos.t1) {
        const q = Math.floor(pos.qty / 2);
        if (q > 0) sellPart(pos, q, pos.t1, m, "t1");
        pos.half = true; pos.stop = pos.entry;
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
    equity, list: trades.map(({ qty0, half, stop, ...t }) => ({ ...t, qty: qty0 })),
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
const EXIT = { stop: { ko: "손절", en: "stop" }, breakeven: { ko: "본전 청산", en: "breakeven" }, t1: { ko: "1차 익절", en: "target 1" }, t2: { ko: "2차 익절", en: "target 2" }, time: { ko: "15:20 정리", en: "15:20 close" } };

// 원인·법칙 설명 (자동 생성, 한/영)
export function explain({ dayType, frg, market, accounts, whatIf, windows, tfs, capital = 1e8 }) {
  const ko = { result: [], cause: [], law: [] }, en = { result: [], cause: [], law: [] };
  const wn = windows.map((w) => WIN_NAME[w].ko).join("·"), wnE = windows.map((w) => WIN_NAME[w].en).join(", ");
  const frgTxt = frg === null ? "자료 없음" : `${frg >= 0 ? "+" : "−"}${Math.abs(Math.round(frg)).toLocaleString("ko-KR")}억원`;
  const frgEn = frg === null ? "n/a" : `${frg >= 0 ? "+" : "−"}KRW ${(Math.abs(frg) / 10).toFixed(1)}B`;
  ko.law.push(`적용 규칙: 09:30 코스피 외국인 순매수 ${frgTxt} → ${dayType === "buy" ? "매수세 강한 날" : "매도세 강한 날"} → ${wn} 시간대, ${tfs.join("/")}분봉.`);
  en.law.push(`Rule applied: KOSPI foreign net at 09:30 ${frgEn} → ${dayType === "buy" ? "strong-buy day" : "strong-sell day"} → ${wnE} window(s), ${tfs.join("/")}-minute bars.`);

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
  const stops = all.filter((t) => t.exits.length === 1 && t.exits[0].why === "stop").length;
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
export function simulateDay({ date, rule, frg, frgSource, market, stocks }) {
  const dayType = dayTypeOf(frg) || "sell";
  const plan = rule.plans[dayType];
  const picks = {};
  for (const w of plan.windows) picks[w] = pickStocks(stocks, rule.windows[w], rule);
  const accounts = plan.tfs.map((tf) => runAccount({ stocks, picks, windows: plan.windows, tf, rule }));
  const whatIf = rule.whatIfLossLimitPct
    ? plan.tfs.map((tf) => { const r = runAccount({ stocks, picks, windows: plan.windows, tf, rule, lossLimitPct: rule.whatIfLossLimitPct }); return { tf, limitPct: rule.whatIfLossLimitPct, pnl: r.pnl, ret: r.ret, trades: r.trades, halted: r.halted }; })
    : [];
  const ex = explain({ dayType, frg, market, accounts, whatIf, windows: plan.windows, tfs: plan.tfs, capital: rule.capital });

  // 재생용 1분 봉: 거래한 종목 + 고른 종목 중 상위 몇 개
  const used = new Set(accounts.flatMap((a) => a.list.map((t) => t.code)));
  for (const w of plan.windows) (picks[w] || []).slice(0, 3).forEach((p) => used.add(p.code));
  const bars = {};
  for (const s of stocks) {
    if (!used.has(s.code)) continue;
    bars[s.code] = { name: s.name, b: s.bars.filter((b) => { const m = minOf(b.ts); return m >= 540 && m <= 930; }).map((b) => [fmtHm(minOf(b.ts)), b.o, b.h, b.l, b.c, b.v]) };
  }
  return {
    date, ruleVersion: rule.version, dayType, frg, frgSource, market,
    plan: { windows: plan.windows.map((w) => ({ id: w, ...rule.windows[w] })), tfs: plan.tfs },
    params: { capital: rule.capital, perTrade: rule.perTrade, maxPositions: rule.maxPositions, closeAt: rule.closeAt, feeBuyPct: rule.feeBuyPct, feeSellPct: rule.feeSellPct },
    picks: Object.fromEntries(Object.entries(picks).map(([w, l]) => [w, l.map((p) => ({ code: p.code, name: p.name, vol: p.vol, buyRatio: +p.buyRatio.toFixed(3), chg: +p.chg.toFixed(2) }))])),
    accounts: accounts.map(({ list, ...a }) => ({ ...a, trades: a.trades })),
    trades: accounts.flatMap((a) => a.list),
    whatIf,
    explain: { ko: ex.ko, en: ex.en },
    stats: { byPattern: ex.byPattern || [], byWindow: ex.byWindow || [], byExit: ex.byExit || [] },
    bars,
    universe: stocks.length,
  };
}
