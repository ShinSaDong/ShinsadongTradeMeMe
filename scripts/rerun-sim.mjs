// 저장된 분봉 원자료(cache/sim-raw)로 지난 날짜를 지금 규칙(scripts/sim-rules.json)으로 다시 계산 — 네트워크 없음
// 사용: node scripts/rerun-sim.mjs [YYYY-MM-DD ...]  (생략하면 원자료가 있는 모든 날)
//   SIM_DRY=1 이면 파일은 안 쓰고 규칙별 손익만 비교해 출력
// 그날 저장된 종목 후보(picks)·외국인 판단을 그대로 써서 ①②③ 결과는 바뀌지 않게 합니다.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { simulateDay, setEngine } from "../static/js/sim-core.mjs";
setEngine(createRequire(import.meta.url)("../static/js/scalp-engine.js"));

const root = new URL("..", import.meta.url);
const OUT = new URL("static/data/sim/", root);
const RAW = new URL("cache/sim-raw/", root);
const rule = JSON.parse(readFileSync(new URL("scripts/sim-rules.json", root), "utf8"));
const dry = process.env.SIM_DRY === "1";
const want = process.argv.slice(2).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x));
const dates = readdirSync(RAW).filter((f) => f.endsWith(".json.gz")).map((f) => f.slice(0, 10)).filter((d) => !want.length || want.includes(d)).sort();
const idxUrl = new URL("index.json", OUT);
const idx = existsSync(idxUrl) ? JSON.parse(readFileSync(idxUrl, "utf8")) : { days: [] };
const sum = (v) => (v ? v.accounts.map((a) => `${a.tf}분 ${a.pnl}`).join("/") : "-");
let total = 0;
for (const iso of dates) {
  const raw = JSON.parse(gunzipSync(readFileSync(new URL(`${iso}.json.gz`, RAW))).toString());
  const prevUrl = new URL(`${iso}.json`, OUT);
  const prev = existsSync(prevUrl) ? JSON.parse(readFileSync(prevUrl, "utf8")) : {};
  const stocks = raw.stocks.map((s) => ({ code: s.code, name: s.name, bars: s.b.map((x) => ({ ts: x[0], o: x[1], h: x[2], l: x[3], c: x[4], v: x[5] })) }));
  const res = simulateDay({
    date: iso, rule,
    frg: prev.frg !== undefined ? prev.frg : raw.frg, frgSource: prev.frgSource ?? raw.frgSource, market: prev.market || raw.market,
    stocks, frgSeries: raw.frgSeries, fixedPicks: prev.picks || raw.fixedPicks || null,
  });
  const diff = Object.keys(res.variants).filter((id) => id !== "r4" && sum(res.variants[id]) !== sum(prev.variants && prev.variants[id]));
  const r4 = res.variants.r4 && res.variants.r4.accounts[0];
  total += r4 ? r4.pnl : 0;
  console.log(`${iso} ④ ${sum(prev.variants && prev.variants.r4)} → ${sum(res.variants.r4)} (${r4 ? r4.trades : 0}건)${diff.length ? "  ⚠ ①②③ 달라짐: " + diff.join(",") : ""}`);
  if (dry) continue;
  res.generatedAt = new Date().toISOString();
  res.universeNote = prev.universeNote ?? null;
  for (const k of ["rerun", "rerunV3"]) if (prev[k]) res[k] = prev[k];
  res.rerunRule = rule.version;
  writeFileSync(prevUrl, JSON.stringify(res));
  idx.days = idx.days.filter((d) => d.date !== iso);
  idx.days.push({
    date: iso, ruleVersion: res.ruleVersion, dayType: res.dayType, frg: res.frg, kospi: res.market?.kospi ?? null,
    accounts: res.accounts.map((a) => ({ tf: a.tf, pnl: a.pnl, ret: a.ret, trades: a.trades, winRate: a.winRate })),
    primary: res.primary,
    variants: Object.fromEntries(Object.entries(res.variants || {}).map(([id, v]) => [id, v.accounts.map((a) => ({ tf: a.tf, pnl: a.pnl, ret: a.ret, trades: a.trades, winRate: a.winRate, mdd: a.mdd }))])),
  });
}
console.log(`④ 합계 ${total.toLocaleString()}원 (${dates.length}일)`);
if (!dry) {
  idx.days.sort((a, b) => b.date.localeCompare(a.date));
  idx.updated = new Date().toISOString();
  writeFileSync(idxUrl, JSON.stringify(idx));
  writeFileSync(new URL("rules.json", OUT), JSON.stringify(rule));
  console.log("✓ 저장 완료");
}
