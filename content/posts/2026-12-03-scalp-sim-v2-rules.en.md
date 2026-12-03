---
title: "Scalping Simulation v2 — a foreign-flow pause rule and a 3-split entry, compared over 6 trading days"
date: 2026-12-03T12:06:00+09:00
description: "The daily scalping simulation now adds ② an intraday foreign-flow rule that pauses and restarts trading and ③ a 3-split entry (34/33/33%). Replaying 11/25–12/2 with the same candidate lists, ② did best on 3- and 5-minute bars, while ③ cut the max drawdown by more than 60% but also cut the gains."
tags: ["scalping simulation", "scaling in", "3-split entry", "foreign flows", "update"]
---

Two rules were added to the [daily scalping simulation](/en/scalp-sim/). Each day is now **run under three rule sets side by side**, and the results pile up in the comparison table at the top of the page. Past days were recomputed with the candidate lists chosen on those days; the existing rule ① reproduced the previously published numbers to the won.

## What changed

| Rule | What it does |
|---|---|
| ① Base | The 09:30 KOSPI foreign net decides the day. Strong-buy days trade morning, lunch and afternoon; strong-sell days only the morning. On a signal, buy KRW 10M in one go |
| ② +Foreign-flow start/stop | ① plus an intraday watch. Pause new entries when the last 10 minutes of foreign net buying are ≤ −KRW 30B or the day's total turns negative; resume at ≥ +KRW 10B with a positive total (even on sell days) |
| ③ +3-split entry | ② plus scaling in: 34% on the signal, 33% at +0.5R with volume, 33% at +1R. After the 2nd buy the stop moves to breakeven, after the 3rd to the average cost |

R is "entry − stop", the amount lost if the trade is wrong.

## Why the split works this way

There are two kinds of split buying: **averaging down** (buying more as price falls) and **pyramiding** (adding only once the move is confirmed). Long-term investors often split purchases evenly over time, but intraday it is different. Most day-trading material agrees on one principle: start small, add only when the trade proves itself, and raise the stop each time you add. Adding to a loser is the most common way scalpers turn small losses into big ones.

- **1st 34%** on the pattern signal. If it fails right away, only a third is lost.
- **2nd 33%** only when a bar closes 0.5R above the first fill with volume at or above the last 10 bars' average.
- **3rd 33%** at +1R under the same conditions, only before target 1 (1.5R) and not in the last 30 minutes before the 15:20 close.
- **Raise the stop** to the first fill after the 2nd buy and to the average cost after the 3rd.
- **Never average down.**

## Six days compared (11/25–12/2)

Cumulative P&L of the three rules with the same candidates and bars. 11/23–24 could not be recomputed because Naver no longer serves minute bars that far back.

| Rule | 1-min | 3-min | 5-min |
|---|---:|---:|---:|
| ① Base | **+KRW 0.69M** | +KRW 0.48M | +KRW 1.51M |
| ② +Flow pause | +KRW 0.62M | **+KRW 1.39M** | **+KRW 1.69M** |
| ③ +3-split | −KRW 1.06M | −KRW 0.10M | +KRW 0.34M |

Risk went the other way.

| 1-min bars | ① Base | ② +Flow pause | ③ +3-split |
|---|---:|---:|---:|
| Worst day | −KRW 1.83M | −KRW 1.56M | **−KRW 0.70M** |
| Largest intraday drawdown | −KRW 2.25M | −KRW 1.68M | **−KRW 0.85M** |
| Trades | 181 | 107 | 161 |

## What we learned

1. **② created "no-trade days."** On 11/25 (KOSPI −6.16%) foreigners sold all day and ② never started; ① lost KRW 0.89M. On 11/26 it paused at 11:04 when foreign selling piled up, turning the 3- and 5-minute accounts from losses into gains.
2. **But ② also blocked a good window.** On 12/2 it paused at 11:25 (10-minute foreign net −KRW 31.3B) and resumed at 13:13, while most of ①'s profit that day came from exactly that lunch window.
3. **③ clearly reduced losses.** The worst day fell from −KRW 1.83M to −KRW 0.70M and the drawdown by over 60%, because failed trades only had a third of the money in them.
4. **③'s weakness is that gains shrink too.** 193 of 305 trades never got a 2nd buy and ended with only 34% in (−KRW 3.27M together). The 50 trades that filled all three legs were the best group (+KRW 1.75M), but raising the stop to breakeven right after the 2nd buy meant 107 trades — over a third — ended at breakeven, shaken out before reaching their targets.

## Next to test

- Raise the stop only halfway to breakeven after the 2nd buy
- A larger first leg (50/30/20)
- A pause threshold scaled to market turnover instead of a fixed −KRW 30B

③ stays the headline result for now; we will decide whether to switch as the table grows.

*Translated from the original Korean post. Hypothetical replay with fixed rules — not investment advice. Six trading days is too short to draw firm conclusions.*
