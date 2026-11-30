// 일일 단타 시뮬레이션 실행기 (GitHub Actions에서 장 마감 후 실행)
// 사용: node scripts/daily-sim.mjs [YYYYMMDD]   (생략하면 오늘, KST)
// 결과: static/data/sim/YYYY-MM-DD.json, static/data/sim/index.json, static/data/sim/rules.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fetchRanking, fetchMinuteDay, fetchMinuteBars, kstDateStr } from "../lib/naver.js";
import { fetchSnapshot } from "../lib/flow.js";
import { createRequire } from "node:module";
import { simulateDay, setEngine } from "../static/js/sim-core.mjs";
setEngine(createRequire(import.meta.url)("../static/js/scalp-engine.js"));

const root = new URL("..", import.meta.url);
const OUT = new URL("static/data/sim/", root);
mkdirSync(OUT, { recursive: true });
const rule = JSON.parse(readFileSync(new URL("scripts/sim-rules.json", root), "utf8"));
const SITE = process.env.SIM_SITE || "https://shinsadongtradememe.com";

const args = (process.argv[2] || "").split(/[,\s]+/).filter((x) => /^\d{8}$/.test(x));
const dates = args.length ? args : [kstDateStr(Date.now())];
for (const day of dates) await runDay(day);

async function runDay(day) {
const iso = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
const isToday = day === kstDateStr(Date.now());
console.log(`▶ 일일 단타 시뮬레이션 ${iso} (규칙 ${rule.version})`);

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

// 1) 09:30 코스피 외국인 순매수 (사이트 1분 수급 저장소)
let frg = null, frgSource = null, market = { kospi: null, kosdaq: null, frgClose: null };
try {
  const f = await getJson(`${SITE}/api/flow?date=${day}&step=1`);
  const snaps = (f.snaps || []).filter((s) => s.markets && s.markets[rule.dayType.market]);
  const at = snaps.filter((s) => s.slot <= rule.dayType.slot).at(-1);
  if (at && at.slot >= "0920") { frg = at.markets[rule.dayType.market].deal?.frg ?? null; frgSource = `${at.slot.slice(0, 2)}:${at.slot.slice(2)} 스냅샷`; }
  const last = snaps.at(-1);
  if (last) market = { kospi: last.markets.KOSPI?.rate ?? null, kosdaq: last.markets.KOSDAQ?.rate ?? null, frgClose: last.markets.KOSPI?.deal?.frg ?? null };
  console.log(`  외국인 ${rule.dayType.slot}: ${frg} 억원 (${frgSource || "없음"}), 스냅샷 ${snaps.length}개`);
} catch (e) { console.log("  수급 저장소 실패:", e.message); }
if (frg === null && isToday) {
  // 저장분이 없으면 지금(마감) 값으로 대신 판단 — 화면에 표시
  try {
    const s = await fetchSnapshot();
    const K = s.markets?.KOSPI;
    if (K && s.bizdate === day) {
      frg = K.deal?.frg ?? null; frgSource = "마감 값(09:30 저장분 없음)";
      market = { kospi: K.rate ?? null, kosdaq: s.markets?.KOSDAQ?.rate ?? null, frgClose: K.deal?.frg ?? null };
    }
  } catch (e) { console.log("  스냅샷 실패:", e.message); }
}

// 2) 거래대금 상위 종목
const all = await fetchRanking();
const uni = all.filter((s) => rule.universe.etf || s.type === "stock")
  .sort((a, b) => (b[rule.universe.by] || 0) - (a[rule.universe.by] || 0))
  .slice(0, rule.universe.n);
console.log(`  종목 ${uni.length}개 (${isToday ? "오늘 순위" : "실행 시점 순위 — 근사"})`);

// 3) 1분 봉
const stocks = [];
for (let i = 0; i < uni.length; i += 5) {
  const part = await Promise.all(uni.slice(i, i + 5).map(async (s) => {
    try {
      let r;
      try { r = await fetchMinuteDay(s.code, day); } catch (e) {
        if (!isToday) throw e;
        r = await fetchMinuteBars(s.code);
        if (r.date !== day) throw new Error(`분봉 날짜 ${r.date}`);
      }
      return { code: s.code, name: s.name, bars: r.bars.filter((b) => b.v >= 0).sort((a, b) => a.ts - b.ts) };
    } catch (e) { console.log(`  ✗ ${s.code} ${s.name}: ${e.message}`); return null; }
  }));
  stocks.push(...part.filter((x) => x && x.bars.length > 30));
}
if (stocks.length < 10) { console.log(`분봉이 있는 종목이 ${stocks.length}개뿐이라 건너뜁니다 (휴장일?)`); return; }

// 4) 시뮬레이션
const res = simulateDay({ date: iso, rule, frg, frgSource, market, stocks });
res.generatedAt = new Date().toISOString();
res.universeNote = isToday ? null : "past";
writeFileSync(new URL(`${iso}.json`, OUT), JSON.stringify(res));
for (const a of res.accounts) console.log(`  ${a.tf}분봉: ${a.trades}건 · ${a.pnl.toLocaleString()}원 (${a.ret}%)`);

// 5) 목록·규칙
const idxUrl = new URL("index.json", OUT);
const idx = existsSync(idxUrl) ? JSON.parse(readFileSync(idxUrl, "utf8")) : { days: [] };
idx.days = idx.days.filter((d) => d.date !== iso);
idx.days.push({
  date: iso, ruleVersion: res.ruleVersion, dayType: res.dayType, frg: res.frg, kospi: res.market?.kospi ?? null,
  accounts: res.accounts.map((a) => ({ tf: a.tf, pnl: a.pnl, ret: a.ret, trades: a.trades, winRate: a.winRate })),
});
idx.days.sort((a, b) => b.date.localeCompare(a.date));
idx.updated = res.generatedAt;
writeFileSync(idxUrl, JSON.stringify(idx));
writeFileSync(new URL("rules.json", OUT), JSON.stringify(rule));
const notesSrc = new URL("scripts/sim-notes.json", root);
if (existsSync(notesSrc)) writeFileSync(new URL("notes.json", OUT), readFileSync(notesSrc));
console.log("✓ 저장 완료");
}
