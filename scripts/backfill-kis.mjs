// 지난 날짜 단타 시뮬레이션 채우기 (한국투자증권 Open API 분봉)
// 네이버 분봉은 약 1주만 남아서, 그보다 오래된 날짜는 한국투자증권 '주식일별분봉조회'(약 1년 보관)로 다시 돌립니다.
// 사용: KIS_APP_KEY=... KIS_APP_SECRET=... node scripts/backfill-kis.mjs 20261102,20261103
// 결과: static/data/sim/YYYY-MM-DD.json + index.json (daily-sim.mjs 와 같은 형식), cache/sim-raw/YYYY-MM-DD.json.gz
//
// 근사인 부분 (결과 JSON의 frgSource·universeNote 에 표시)
// - 09:30 코스피 외국인 순매수는 지난 날짜 자료가 없어서 그날 '마감' 외국인 순매수로 매수일/매도일을 정합니다.
//   ② 외국인 정지 게이트용 1분 수급도 없어서 ②는 ①과 같은 규칙으로 돌아갑니다.
// - 종목 후보는 '지금' 거래대금 상위 약 200종목 가운데 그날 거래대금(종가×거래량) 상위 50종목입니다.
//   그날만 반짝 거래가 몰렸다가 지금 순위에 없는 종목은 빠질 수 있어요.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { fetchRanking, NAVER_HEADERS } from "../lib/naver.js";
import { fetchIndexTrend, fetchIndexDaily } from "../lib/flow.js";
import { simulateDay, setEngine } from "../static/js/sim-core.mjs";
setEngine(createRequire(import.meta.url)("../static/js/scalp-engine.js"));

const root = new URL("..", import.meta.url);
const OUT = new URL("static/data/sim/", root);
const RAW = new URL("cache/sim-raw/", root);
mkdirSync(OUT, { recursive: true });
mkdirSync(RAW, { recursive: true });
const rule = JSON.parse(readFileSync(new URL("scripts/sim-rules.json", root), "utf8"));

const KIS = "https://openapi.koreainvestment.com:9443";
const APP_KEY = process.env.KIS_APP_KEY || "";
const APP_SECRET = process.env.KIS_APP_SECRET || "";
if (!APP_KEY || !APP_SECRET) {
  console.error("KIS_APP_KEY / KIS_APP_SECRET 이 없습니다. 저장소 Settings → Secrets and variables → Actions 에 넣어 주세요.");
  process.exit(1);
}
const dates = (process.argv[2] || "").split(/[,\s]+/).filter((x) => /^\d{8}$/.test(x)).sort();
if (!dates.length) { console.error("날짜를 YYYYMMDD 로 넣어 주세요 (쉼표로 여러 날)."); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (d8) => `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}`;
const kstEpoch = (d8, hms) => Date.UTC(+d8.slice(0, 4), +d8.slice(4, 6) - 1, +d8.slice(6, 8), +hms.slice(0, 2) - 9, +hms.slice(2, 4), 0);

// ---------- 한국투자증권 ----------
let token = null;
async function getToken() {
  const r = await fetch(`${KIS}/oauth2/tokenP`, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ grant_type: "client_credentials", appkey: APP_KEY, appsecret: APP_SECRET }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error(`토큰 발급 실패 (${r.status} ${j.error_code || ""} ${j.error_description || j.msg1 || ""})`);
  return j.access_token;
}

let lastCall = 0;
async function kisGet(path, trId, params) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = lastCall + 130 - Date.now(); // 초당 약 7회로 천천히
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const r = await fetch(`${KIS}${path}?${new URLSearchParams(params)}`, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        authorization: `Bearer ${token}`, appkey: APP_KEY, appsecret: APP_SECRET, tr_id: trId, custtype: "P",
      },
    });
    const j = await r.json().catch(() => ({}));
    if (j.rt_cd === "0") return j;
    if (j.msg_cd === "EGW00201" || r.status === 429 || r.status >= 500) { await sleep(1000 * (attempt + 1)); continue; }
    throw new Error(`${r.status} ${j.msg_cd || ""} ${j.msg1 || ""}`.trim());
  }
  throw new Error("호출 한도 초과가 계속됨");
}

// 주식일별분봉조회: 기준 시각부터 거꾸로 최대 120분씩 → 09:00까지 반복
async function kisMinuteDay(code, d8) {
  const rows = new Map();
  let hour = "153000";
  for (let page = 0; page < 6; page++) {
    const j = await kisGet("/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice", "FHKST03010230", {
      FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code, FID_INPUT_HOUR_1: hour, FID_INPUT_DATE_1: d8,
      FID_PW_DATA_INCU_YN: "N", FID_FAKE_TICK_INCU_YN: "",
    });
    const arr = (j.output2 || []).filter((x) => x && x.stck_bsop_date === d8 && x.stck_cntg_hour);
    if (!arr.length) break;
    for (const x of arr) rows.set(x.stck_cntg_hour, x);
    const minH = arr.map((x) => x.stck_cntg_hour).sort()[0];
    if (minH <= "090000" || arr.length < 100) break;
    const m = +minH.slice(0, 2) * 60 + +minH.slice(2, 4) - 1;
    const next = `${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
    if (next >= hour) break;
    hour = next;
  }
  return [...rows.values()]
    .filter((x) => x.stck_cntg_hour >= "090000" && x.stck_cntg_hour <= "153000")
    .map((x) => ({ ts: kstEpoch(d8, x.stck_cntg_hour), o: +x.stck_oprc, h: +x.stck_hgpr, l: +x.stck_lwpr, c: +x.stck_prpr, v: +x.cntg_vol }))
    .filter((b) => b.c > 0 && b.v >= 0)
    .sort((a, b) => a.ts - b.ts);
}

// ---------- 네이버 일봉 (그날 거래대금으로 종목 고르기) ----------
async function naverDaily(code) {
  const r = await fetch(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=day&count=80&requestType=0`, { headers: NAVER_HEADERS });
  if (!r.ok) throw new Error(String(r.status));
  const txt = await r.text();
  const map = new Map();
  for (const m of txt.matchAll(/data="(\d{8})\|([\d.]+)\|([\d.]+)\|([\d.]+)\|([\d.]+)\|(\d+)"/g)) map.set(m[1], +m[5] * +m[6]);
  return map;
}

// ---------- 실행 ----------
token = await getToken();
console.log("✓ 한국투자증권 토큰 발급");

const pool = (await fetchRanking(fetch, 100)).filter((s) => rule.universe.etf || s.type === "stock");
console.log(`  후보 ${pool.length}종목 (지금 거래대금 상위)`);
const daily = new Map();
for (let i = 0; i < pool.length; i += 8) {
  await Promise.all(pool.slice(i, i + 8).map(async (s) => { try { daily.set(s.code, await naverDaily(s.code)); } catch { /* 건너뜀 */ } }));
}
const [kospiDaily, kosdaqDaily] = await Promise.all([fetchIndexDaily("KOSPI", 80).catch(() => []), fetchIndexDaily("KOSDAQ", 80).catch(() => [])]);

const summary = [];
for (const d8 of dates) {
  const date = iso(d8);
  console.log(`▶ ${date} (규칙 ${rule.version}, 한국투자증권 분봉)`);
  const uni = pool
    .map((s) => ({ ...s, dv: daily.get(s.code)?.get(d8) || 0 }))
    .filter((s) => s.dv > 0)
    .sort((a, b) => b.dv - a.dv)
    .slice(0, rule.universe.n);
  if (uni.length < 10) { console.log(`  그날 일봉이 있는 종목이 ${uni.length}개뿐 (휴장일?) — 건너뜀`); summary.push(`${date}: 건너뜀(휴장?)`); continue; }

  let frg = null, frgSource = null;
  try { const t = await fetchIndexTrend("KOSPI", d8); if (t && t.frg !== null) { frg = t.frg; frgSource = "그날 마감 외국인 순매수 (09:30 자료 없음 · 근사)"; } } catch (e) { console.log("  수급 실패:", e.message); }
  const market = {
    kospi: kospiDaily.find((x) => x.date === d8)?.rate ?? null,
    kosdaq: kosdaqDaily.find((x) => x.date === d8)?.rate ?? null,
    frgClose: frg,
  };
  console.log(`  외국인(마감): ${frg} 억원 · 코스피 ${market.kospi}%`);

  const stocks = [];
  let fail = 0;
  for (const s of uni) {
    try {
      const bars = await kisMinuteDay(s.code, d8);
      if (bars.length > 30) stocks.push({ code: s.code, name: s.name, bars });
    } catch (e) { fail++; if (fail <= 3) console.log(`  ✗ ${s.code} ${s.name}: ${e.message}`); }
  }
  console.log(`  분봉 ${stocks.length}/${uni.length}종목`);
  if (stocks.length < 10) { summary.push(`${date}: 분봉 부족 ${stocks.length}종목`); continue; }

  writeFileSync(new URL(`${date}.json.gz`, RAW), gzipSync(JSON.stringify({
    date, source: "kis", frg, frgSource, market, frgSeries: null, flowSeries: null, fixedPicks: null,
    stocks: stocks.map((s) => ({ code: s.code, name: s.name, b: s.bars.map((b) => [b.ts, b.o, b.h, b.l, b.c, b.v]) })),
  })));

  const res = simulateDay({ date, rule, frg, frgSource, market, stocks, frgSeries: null });
  res.generatedAt = new Date().toISOString();
  res.universeNote = "kis-backfill";
  res.backfill = { source: "한국투자증권 주식일별분봉조회", frg: "close", universe: "지금 상위 종목 중 그날 거래대금 상위" };
  writeFileSync(new URL(`${date}.json`, OUT), JSON.stringify(res));
  const line = Object.entries(res.variants || {}).map(([id, v]) => `${id} ` + v.accounts.map((a) => `${a.tf}분 ${a.trades}건 ${a.pnl.toLocaleString("ko-KR")}원`).join(" · ")).join(" | ");
  console.log(`  ${res.dayType === "buy" ? "매수일" : "매도일"} · ${line}`);

  const idxUrl = new URL("index.json", OUT);
  const idx = existsSync(idxUrl) ? JSON.parse(readFileSync(idxUrl, "utf8")) : { days: [] };
  idx.days = idx.days.filter((d) => d.date !== date);
  idx.days.push({
    date, ruleVersion: res.ruleVersion, dayType: res.dayType, frg: res.frg, kospi: res.market?.kospi ?? null,
    accounts: res.accounts.map((a) => ({ tf: a.tf, pnl: a.pnl, ret: a.ret, trades: a.trades, winRate: a.winRate })),
    primary: res.primary, backfill: true,
    variants: Object.fromEntries(Object.entries(res.variants || {}).map(([id, v]) => [id, v.accounts.map((a) => ({ tf: a.tf, pnl: a.pnl, ret: a.ret, trades: a.trades, winRate: a.winRate, mdd: a.mdd }))])),
  });
  idx.days.sort((a, b) => b.date.localeCompare(a.date));
  idx.updated = res.generatedAt;
  writeFileSync(idxUrl, JSON.stringify(idx));
  const a0 = res.accounts.map((a) => `${a.tf}분 ${Math.round(a.pnl / 1e4).toLocaleString("ko-KR")}만`).join(", ");
  summary.push(`${date}: ${res.dayType === "buy" ? "매수일" : "매도일"} · 대표(${res.primary}) ${a0}`);
}

console.log("\n=== 요약 ===\n" + summary.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, "### 지난 날짜 단타 시뮬레이션 (한국투자증권 분봉)\n\n" + summary.map((s) => `- ${s}`).join("\n") + "\n", { flag: "a" });
