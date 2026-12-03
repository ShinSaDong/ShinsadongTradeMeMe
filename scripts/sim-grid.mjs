// 규칙 조합 비교(그리드) — cache/sim-raw 원자료로 여러 규칙을 한꺼번에 돌려 매수세·매도세 날 × 분봉별로 집계
// 사용: node scripts/sim-grid.mjs  → stdout 표 + cache/sim-grid.json
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { runAccount, buildGate, pickStocks, dayTypeOf, setEngine } from "../static/js/sim-core.mjs";
setEngine(createRequire(import.meta.url)("../static/js/scalp-engine.js"));
const root = new URL("..", import.meta.url);
const rule = JSON.parse(readFileSync(new URL("scripts/sim-rules.json", root), "utf8"));
const RAW = new URL("cache/sim-raw/", root);
const files = readdirSync(RAW).filter((f) => f.endsWith(".json.gz")).sort();
const days = files.map((f) => {
  const r = JSON.parse(gunzipSync(readFileSync(new URL(f, RAW))).toString());
  const stocks = r.stocks.map((s) => ({ code: s.code, name: s.name, bars: s.b.map((x) => ({ ts: x[0], o: x[1], h: x[2], l: x[3], c: x[4], v: x[5] })) }));
  const have = new Set(stocks.map((s) => s.code));
  const picks = {};
  for (const w of Object.keys(rule.windows)) picks[w] = (r.fixedPicks && Array.isArray(r.fixedPicks[w])) ? r.fixedPicks[w].filter((p) => have.has(p.code)) : pickStocks(stocks, rule.windows[w], rule);
  return { date: r.date, frg: r.frg, dayType: dayTypeOf(r.frg) || "sell", frgSeries: r.frgSeries, stocks, picks };
});
const WIN = { M: ["morning"], L: ["lunch"], A: ["afternoon"], ML: ["morning", "lunch"], LA: ["lunch", "afternoon"], MLA: ["morning", "lunch", "afternoon"] };
const GATES = { off: null, g300: { ...rule.gate }, g500: { lookback: 10, stopBelow: -500, resumeAbove: 200, cumFloor: 0 }, cum: { lookback: 10, stopBelow: -1e9, resumeAbove: 0, cumFloor: 0 } };
const SPLITS = { one: null, s3be: { ...rule.split, raise: "be" }, s3half: { ...rule.split, raise: "half" }, s532: { ...rule.split, weights: [0.5, 0.3, 0.2], raise: "half" } };
const out = [];
for (const d of days) {
  for (const [gk, gcfg] of Object.entries(GATES)) {
    const G = gcfg ? buildGate(d.frgSeries, d.dayType, gcfg) : null;
    if (gcfg && !G) continue;
    for (const [wk, wins] of Object.entries(WIN)) for (const [sk, scfg] of Object.entries(SPLITS)) for (const tf of [1, 3, 5]) {
      const a = runAccount({ stocks: d.stocks, picks: d.picks, windows: wins, tf, rule, gate: G ? G.gate : null, split: scfg });
      out.push({ date: d.date, dayType: d.dayType, tf, win: wk, gate: gk, split: sk, pnl: a.pnl, trades: a.trades, mdd: a.mdd });
    }
  }
}
writeFileSync(new URL("cache/sim-grid.json", root), JSON.stringify({ days: days.map((d) => ({ date: d.date, dayType: d.dayType, frg: d.frg })), rows: out }));
console.log("days", days.map((d) => d.date + ":" + d.dayType).join(" "), "rows", out.length);
