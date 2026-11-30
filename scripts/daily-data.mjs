// 장날 자동 게시용 데이터 모으기 (GitHub Actions에서 실행 — 예약 작업 세션은 외부 사이트에 직접 못 붙음)
// 사용: node scripts/daily-data.mjs [YYYYMMDD]   (생략하면 오늘, KST)
// 결과: static/data/daily/YYYY-MM-DD.json
//   flow   : 5분 간격 코스피·코스닥 지수 등락률과 개인·외국인·기관 누적 순매수(억원) — 사이트 1분 수급 저장소
//   close  : 마지막 값(장 마감 기준)
//   top    : 거래대금 상위 15종목 (오늘 실행일 때만)
import { mkdirSync, writeFileSync } from "node:fs";
import { kstDateStr } from "../lib/naver.js";

const SITE = process.env.SIM_SITE || "https://shinsadongtradememe.com";
const arg = process.argv[2] || "";
const day = /^\d{8}$/.test(arg) ? arg : kstDateStr(Date.now());
const iso = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
const OUT = new URL("../static/data/daily/", import.meta.url);
mkdirSync(OUT, { recursive: true });

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { accept: "application/json" } });
      if (r.ok) return await r.json();
    } catch (e) { /* 재시도 */ }
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw new Error("fetch failed " + url);
}

const pick = (m) => m ? {
  rate: m.rate ?? null, price: m.price ?? null,
  ind: m.deal?.ind ?? null, frg: m.deal?.frg ?? null, ins: m.deal?.ins ?? null,
  prog: m.prog?.total ?? null, up: m.breadth ? (m.breadth.rise ?? 0) + (m.breadth.upper ?? 0) : null,
  down: m.breadth ? (m.breadth.fall ?? 0) + (m.breadth.lower ?? 0) : null,
} : null;

const f = await getJson(`${SITE}/api/flow?date=${day}&step=5`);
const snaps = (f.snaps || []).filter((s) => s.markets && s.markets.KOSPI);
if (!snaps.length) { console.log(`${iso}: 수급 저장분이 없습니다 (휴장일?)`); process.exit(0); }
const flow = snaps.map((s) => ({ t: `${s.slot.slice(0, 2)}:${s.slot.slice(2, 4)}`, K: pick(s.markets.KOSPI), Q: pick(s.markets.KOSDAQ) }));
const last = flow.at(-1);

let top = [];
if (iso === new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) {
  try {
    const r = await getJson(`${SITE}/api/rank?n=15&by=value`);
    top = (r.stocks || []).map((s) => ({ code: s.code, name: s.name, rate: s.changeRate ?? s.rate ?? null, value: s.value ?? null, price: s.price ?? null }));
  } catch (e) { console.log("순위 실패:", e.message); }
}

const out = { date: iso, generatedAt: new Date().toISOString(), unit: "억원", flow, close: { t: last.t, K: last.K, Q: last.Q }, top };
writeFileSync(new URL(`${iso}.json`, OUT), JSON.stringify(out));
console.log(`✓ ${iso}: 스냅샷 ${flow.length}개, 마감 ${last.t} 코스피 ${last.K?.rate}% 외국인 ${last.K?.frg}억`);
