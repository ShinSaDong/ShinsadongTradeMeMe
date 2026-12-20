---
title: "AutoMeMe — Strategies and Validation Log of a Home-Built Auto-Trading Program"
description: "Trading rules and paper-trading validation results of AutoMeMe, the Korean stock auto-trading program the site's author builds and uses. Winning and losing days are both recorded as they are."
url: /en/automeme/
---

## What is AutoMeMe

**AutoMeMe** is a desktop program for automated trading of Korean stocks (KOSPI/KOSDAQ) that the site's author builds and uses personally. It receives real-time trades, order books and VI (volatility interruption) events through a brokerage API, looks for the signals below and places orders.

If [Scalping](/en/scalp/) and [Scalp Sim](/en/scalp-sim/) are where rules are **checked against past minute bars**, AutoMeMe is where those rules are **run as real orders during market hours**. It is currently in the **validation stage** before live use, and this page shows only the strategy rules and paper-trading results.

## How it is validated

- **10 paper-trading days**: a day counts only if the program was on before the open and stayed on until the close, with no limit or setting changes during the session.
- **Tracked per signal**: P&L, win rate and loss causes are recorded per strategy; after 10 days each signal is judged separately for live use.
- **Post-close review**: every day the results are reviewed and fixes apply from the next day. Rules are never changed during the session.

## Strategies

### 1. Scalping signals (trend-following: add only on the way up)

Candidates are top-turnover stocks and stocks that hit an upward VI. Signals are evaluated on 3-minute bars (1-minute bars for VI signals).

| Signal | Description | Entry window |
|---|---|---|
| MA pullback | In an uptrend (5MA above 20MA), price dips to a moving average, then a bullish bar with rising volume closes back above the 5MA | 09:15–14:30 |
| Opening range breakout | Price breaks the 09:00–09:15 high on volume (≥1.3× recent average) and holds above it | 09:15–10:30 |
| VI release breakout | Within 3 minutes after an upward VI is released, volume surges above the trigger price | 3 min after release |
| VI release pullback | After release, price pulls back near the trigger price or VWAP, then rebounds | 30 min after release |

- **Entry score**: time of day, VWAP position, 5-minute trend, chase distance and stop width give a 0–100 score; only the best signal with **55 or more** is taken. After a long upper wick, no chasing until the high is reclaimed.
- **Stop width**: entries only when the stop is at least 0.5% and 3 ticks, and at most 1.5%. Stops that are too tight lose to fees and tax.
- **3-part entry**: start with 34% of the budget and add 33% only when price is 0.5R and 1R above the first fill with volume (R = entry − stop). **No averaging down.**
- **Exit**: half at 1.5R, the rest at 2.5R. After the first target the stop moves to break-even, and everything is closed at 15:10.

### 2. VI grid buying (counter-trend: buy the dip, sell the bounce)

Aims at the cool-down right after an upward VI is released. It started from the [VI 3-part backtest](/en/scalp-sim/).

| Step | Price (P = first price after release = 100) | Average | Take-profit |
|---|---|---|---|
| 1st (KRW 300k) | 98.00 (P −2%) | 98.00 | 99.47 |
| 2nd (KRW 300k) | 95.06 (1st −3%) | 96.51 | 97.96 |
| 3rd (KRW 400k) | 92.21 (2nd −3%) | 94.74 | 96.16 |
| Stop | 90.95 (average −4% once all three are bought) | | |

- **Targets**: upward VIs released 09:30–14:00, stocks with at least KRW 1 billion traded so far
- **Take-profit**: re-set to average price +1.5% after every fill, sell everything
- **Stop**: average −4% once all three steps are bought (no stop before that), or a time stop if not profitable 60 minutes after the first fill
- **3rd step**: bought only after the price bounces back to at least the 2nd fill price; if it falls to the 3rd price without that bounce, everything is sold instead
- **Risky VIs**: re-triggered, +20% or more from the open, or under KRW 3 billion traded — only the 1st step, at half size (KRW 150k)
- **Other**: give up if the 1st step isn't filled within 30 minutes of release; from the 2nd step, at least 1.5% below the last fill and 2 minutes apart; 2 entries per stock per day; 5 positions at once; close at 15:10

A 1st-step-only win is about +0.4% of the KRW 1M per-stock budget (about +KRW 3,800 after costs), while a full 3-step stop is about −4.2% (about −KRW 42,000). **One loss takes roughly 11 first-step wins to recover**, so the whole strategy depends on keeping a very high win rate.

> Since 2026-12-20, [Scalp Sim](/en/scalp-sim/)'s ④ VI 3-part rule replays 1-minute bars with the same numbers as this program (buys at −2%, −3%, −3%; take-profit at average +1.5%; stop at average −4% after the 3rd buy). Live fills and the 1-minute replay are compared side by side.

### 3. Common safeguards

- Automated trading stops for the day when the per-order limit, daily buy limit or daily loss limit is hit.
- It trades only the shares the program itself bought; other holdings are never touched.
- Orders are limit orders at the current price, cancelled and re-sent if unfilled. End-of-day sells step the price down until they fill.

## Paper-trading log

| Date | Type | Trades | Wins | Realized P&L | Summary |
|---|---|---|---|---|---|
| 12/14 | Paper (not counted) | 14 | 7 | +KRW 62,563 | Started after noon and limits were changed mid-session, so it is not counted. Including one unsold position's unrealized loss, it was roughly break-even |
| 12/15 | Hypothetical replay | 16 | 14 | +KRW 219,292 | The program restarted often, so the day was replayed on 1-minute bars as if it had stayed on. 13 first-step VI grid wins made about +KRW 45,000 each; 2 time stops (−KRW 509,000) took back most of it |

- The paper account uses KRW 10 million per trade (about KRW 3.33 million per step); amounts include fees and tax.
- **10-day validation progress: 0 / 10.** The two days above did not meet the conditions.

### What we have learned so far

- **MA pullback was weak against costs.** With 0.5–0.7% stops and about 0.23% round-trip cost, roughly 64% of its losses were fees and tax. Single-share high-priced stocks made it worse.
- **VI grid wins small and often, and loses big occasionally.** 7–8 first-step wins roughly equaled one full 3-step loss. Every loss so far was a time stop after buying the 2nd or 3rd step.
- **Thinly traded stocks don't sell.** A KRW 3.3 million position in a stock with only KRW 100 million turnover could not be closed at the end of day, so stocks under KRW 1 billion turnover are now excluded.
- **Many VIs never reach the 1st step.** Between about one-third and four-fifths of plans ended without a trade.

### Next to check

- Shortening the time stop after the 2nd/3rd step from 60 to 30–40 minutes
- Limiting VIs released after 13:30 to the 2nd step only
- MA pullback: stop width ≥ 0.8%, no single-share stocks, no new entries after 14:30

## Disclaimer

AutoMeMe is the author's personal program and is not distributed or sold. Results on this page come from a paper account and hypothetical replays; 1-minute replays cannot see the order of prices inside a bar or queue position, so they may look better than reality. Everything here is for reference only and is not investment advice.
