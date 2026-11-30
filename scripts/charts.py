#!/usr/bin/env python3
"""장날 자동 게시용 그래프 만들기 (블로그·X·티스토리 공용)

사용:
  python3 scripts/charts.py flow 2026-11-30     # static/data/daily/<날짜>.json → 수급 그래프
  python3 scripts/charts.py sim  2026-11-30     # static/data/sim/<날짜>.json  → 1억 단타 시뮬 그래프
  python3 scripts/charts.py us   2026-12-01 us.json   # 어제 미국장 카드 (숫자는 예약 작업이 확인해서 JSON으로 넘김)

결과: static/img/daily/<날짜>/
  flow-card.png  (X 1200×675)   flow-line.png (블로그)   flow-anim.gif (티스토리, 움직이는 그림)
  sim-card.png   (X 1200×675)   sim-equity.png (블로그)  sim-anim.gif  (티스토리)
  us-card.png    (X 1200×675)

필요: pip install matplotlib koreanize-matplotlib pillow
us.json 형식: {"title":"12/1 어제 미국장", "items":[{"name":"다우","rate":0.52,"price":"44,910"}, ...],
               "lines":["한 줄 요약 1", "한 줄 요약 2"]}
"""
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import koreanize_matplotlib  # noqa: F401  (한글 글꼴)
import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation, PillowWriter

ROOT = Path(__file__).resolve().parent.parent
BG, PANEL, TEXT, MUTED, LINE = "#0d1117", "#161b22", "#e6edf3", "#8b949e", "#30363d"
UP, DOWN, GOLD, SKY, VIOLET, GREEN = "#f04452", "#3d7bfa", "#f0b90b", "#38bdf8", "#a78bfa", "#16c784"
INV = {"frg": ("외국인", GOLD), "ins": ("기관", SKY), "ind": ("개인", VIOLET)}
BRAND = "shinsadongtradememe.com"

plt.rcParams.update({
    "figure.facecolor": BG, "axes.facecolor": BG, "savefig.facecolor": BG,
    "axes.edgecolor": LINE, "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
    "text.color": TEXT, "axes.grid": True, "grid.color": "#21262d", "grid.linewidth": 0.8,
    "axes.spines.top": False, "axes.spines.right": False, "font.size": 12, "axes.unicode_minus": False,
})


def sgn(v, unit="", d=0):
    if v is None:
        return "-"
    s = "+" if v > 0 else ("-" if v < 0 else "")
    return f"{s}{abs(v):,.{d}f}{unit}"


def eok(v):
    """억원 → '+1.2조' / '−3,669억'"""
    if v is None:
        return "-"
    s = "+" if v > 0 else ("-" if v < 0 else "")
    a = abs(v)
    return f"{s}{a / 10000:.2f}조" if a >= 10000 else f"{s}{a:,.0f}억"


def won(v):
    s = "+" if v > 0 else ("-" if v < 0 else "")
    a = abs(v)
    return f"{s}{a / 1e4:,.0f}만원" if a >= 1e4 else f"{s}{a:,.0f}원"


def out_dir(date):
    p = ROOT / "static" / "img" / "daily" / date
    p.mkdir(parents=True, exist_ok=True)
    return p


def stamp(fig, date):
    fig.text(0.985, 0.02, f"{BRAND} · {date}", ha="right", va="bottom", fontsize=11, color=MUTED)


def mdlabel(date):
    import datetime as dt
    d = dt.date.fromisoformat(date)
    return f"{d.month}/{d.day}({'월화수목금토일'[d.weekday()]})"


# ---------------- 수급 ----------------
def flow(date):
    d = json.loads((ROOT / "static" / "data" / "daily" / f"{date}.json").read_text())
    fl = [x for x in d["flow"] if x.get("K")]
    t = [x["t"] for x in fl]
    K = d["close"]["K"]
    Q = d["close"].get("Q") or {}
    out = out_dir(date)

    # 1) X 카드: 지수 + 투자자별 순매수 막대 + 외국인 장중 흐름
    fig = plt.figure(figsize=(12, 6.75), dpi=100)
    fig.text(0.04, 0.9, f"{mdlabel(date)} 국장 수급 한눈에", fontsize=30, fontweight="bold")
    fig.text(0.04, 0.83, f"코스피 {sgn(K.get('rate'), '%', 2)}   ·   코스닥 {sgn(Q.get('rate'), '%', 2)}   ·   마감 {d['close']['t']} 기준",
             fontsize=17, color=MUTED)
    ax = fig.add_axes([0.1, 0.12, 0.34, 0.6])
    keys = ["frg", "ins", "ind"]
    vals = [K.get(k) or 0 for k in keys]
    bars = ax.barh([INV[k][0] for k in keys][::-1], vals[::-1], color=[UP if v > 0 else DOWN for v in vals[::-1]], height=0.55)
    ax.axvline(0, color=LINE)
    ax.set_title("코스피 투자자별 순매수", loc="left", fontsize=15, color=TEXT)
    ax.tick_params(axis="y", labelsize=15)
    ax.grid(axis="y", visible=False)
    lim = max(abs(v) for v in vals) or 1
    ax.set_xlim(-lim * 2.1, lim * 2.1)
    for b, v in zip(bars, vals[::-1]):
        ax.text(v + (lim * 0.05 if v >= 0 else -lim * 0.05), b.get_y() + b.get_height() / 2, eok(v),
                va="center", ha="left" if v >= 0 else "right", fontsize=16, fontweight="bold", color=UP if v > 0 else DOWN)
    ax.set_xticks([])
    ax2 = fig.add_axes([0.52, 0.12, 0.44, 0.6])
    for k in keys:
        ax2.plot(range(len(t)), [x["K"].get(k) or 0 for x in fl], color=INV[k][1], lw=2.6 if k == "frg" else 1.8, label=INV[k][0])
    ax2.axhline(0, color=LINE)
    ax2.set_title("장중 누적 순매수 흐름 (억원)", loc="left", fontsize=15, color=TEXT)
    step = max(1, len(t) // 6)
    ax2.set_xticks(range(0, len(t), step))
    ax2.set_xticklabels(t[::step])
    ax2.legend(loc="upper left", frameon=False, ncol=3, fontsize=12)
    stamp(fig, date)
    fig.savefig(out / "flow-card.png")
    plt.close(fig)

    # 2) 블로그용 장중 흐름 (지수 등락률 + 투자자 누적)
    fig, (a1, a2) = plt.subplots(2, 1, figsize=(10, 6.4), dpi=110, sharex=True, gridspec_kw={"height_ratios": [1, 1.6]})
    x = range(len(t))
    a1.plot(x, [f["K"].get("rate") or 0 for f in fl], color=GOLD, lw=2, label="코스피")
    a1.plot(x, [(f.get("Q") or {}).get("rate") or 0 for f in fl], color=SKY, lw=1.6, label="코스닥")
    a1.axhline(0, color=LINE)
    a1.set_ylabel("등락률 %")
    a1.legend(loc="upper left", frameon=False, ncol=2)
    a1.set_title(f"{mdlabel(date)} 지수와 투자자별 누적 순매수 (코스피, 5분 간격)", loc="left", color=TEXT, fontsize=13)
    for k in keys:
        a2.plot(x, [f["K"].get(k) or 0 for f in fl], color=INV[k][1], lw=2.4 if k == "frg" else 1.6, label=f"{INV[k][0]} {eok(K.get(k))}")
    a2.axhline(0, color=LINE)
    a2.set_ylabel("억원")
    a2.legend(loc="upper left", frameon=False, ncol=3)
    a2.set_xticks(range(0, len(t), step))
    a2.set_xticklabels(t[::step])
    fig.tight_layout()
    stamp(fig, date)
    fig.savefig(out / "flow-line.png")
    plt.close(fig)

    # 3) 티스토리용 움직이는 그림: 시간이 흐르며 누적 순매수 선이 그려짐
    fig, ax = plt.subplots(figsize=(8, 4.5), dpi=90)
    ys = {k: [f["K"].get(k) or 0 for f in fl] for k in keys}
    lo = min(min(v) for v in ys.values())
    hi = max(max(v) for v in ys.values())
    pad = (hi - lo) * 0.12 or 10
    lines = {k: ax.plot([], [], color=INV[k][1], lw=2.6 if k == "frg" else 1.8, label=INV[k][0])[0] for k in keys}
    ax.set_xlim(0, len(t) - 1)
    ax.set_ylim(lo - pad, hi + pad)
    ax.axhline(0, color=LINE)
    ax.set_xticks(range(0, len(t), step))
    ax.set_xticklabels(t[::step])
    ax.legend(loc="upper left", frameon=False, ncol=3)
    ttl = ax.set_title("", loc="left", color=TEXT, fontsize=13)
    clock = ax.text(0.99, 0.04, "", transform=ax.transAxes, ha="right", fontsize=20, fontweight="bold", color=GOLD)
    fig.tight_layout()

    frames = list(range(1, len(t) + 1)) + [len(t)] * 12

    def upd(n):
        for k in keys:
            lines[k].set_data(range(n), ys[k][:n])
        clock.set_text(t[n - 1])
        ttl.set_text(f"{mdlabel(date)} 코스피 누적 순매수 · 외국인 {eok(ys['frg'][n - 1])}")
        return list(lines.values()) + [clock, ttl]

    FuncAnimation(fig, upd, frames=frames, blit=False).save(out / "flow-anim.gif", writer=PillowWriter(fps=8))
    plt.close(fig)
    print("flow:", *(p.name for p in sorted(out.glob("flow-*"))))


# ---------------- 단타 시뮬레이션 ----------------
def sim(date):
    d = json.loads((ROOT / "static" / "data" / "sim" / f"{date}.json").read_text())
    accs = d["accounts"]
    out = out_dir(date)
    cols = [GOLD, SKY, VIOLET]
    eq0 = accs[0]["equity"]
    t = [e[0] for e in eq0]
    step = max(1, len(t) // 7)
    cap = d["params"]["capital"]
    day_kind = "외국인 매수세 강한 날" if d["dayType"] == "buy" else "외국인 매도세 강한 날"

    def draw_equity(ax, n=None, lw=2.2):
        for a, c in zip(accs, cols):
            v = [e[1] / 1e4 for e in a["equity"]][: n or None]
            ax.plot(range(len(v)), v, color=c, lw=lw, label=f"{a['tf']}분봉 {won(a['pnl'])}")
        ax.axhline(cap / 1e4, color=MUTED, lw=1, ls="--")
        ax.set_xlim(0, len(t) - 1)
        ax.set_xticks(range(0, len(t), step))
        ax.set_xticklabels(t[::step])
        ax.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}만"))

    # 1) X 카드
    best = max(accs, key=lambda a: a["pnl"])
    fig = plt.figure(figsize=(12, 6.75), dpi=100)
    fig.text(0.04, 0.9, f"{mdlabel(date)} 1억 단타 시뮬레이션", fontsize=30, fontweight="bold")
    fig.text(0.04, 0.83, f"{day_kind} · {'/'.join(str(x) for x in d['plan']['tfs'])}분봉 · 규칙 {d['ruleVersion']}", fontsize=17, color=MUTED)
    for i, (a, c) in enumerate(zip(accs, cols)):
        y = 0.66 - i * 0.17
        fig.text(0.05, y, f"{a['tf']}분봉", fontsize=17, color=c, fontweight="bold")
        fig.text(0.05, y - 0.065, f"{won(a['pnl'])}  ({sgn(a['ret'], '%', 2)})", fontsize=24, fontweight="bold",
                 color=UP if a["pnl"] > 0 else (DOWN if a["pnl"] < 0 else TEXT))
        fig.text(0.05, y - 0.105, f"거래 {a['trades']}건 · 승률 {a['winRate'] if a['winRate'] is not None else '-'}%", fontsize=12, color=MUTED)
    ax = fig.add_axes([0.4, 0.12, 0.56, 0.62])
    draw_equity(ax)
    ax.set_title("계좌 평가금액 (1억 = 점선)", loc="left", fontsize=15, color=TEXT)
    ax.legend(loc="lower right", frameon=False, fontsize=11)
    stamp(fig, date)
    fig.savefig(out / "sim-card.png")
    plt.close(fig)

    # 2) 블로그용 평가금액 곡선 + 거래 시각 표시
    fig, ax = plt.subplots(figsize=(10, 5), dpi=110)
    draw_equity(ax)
    idx = {h: i for i, h in enumerate(t)}
    for tr in d["trades"]:
        if tr["tf"] != best["tf"] or tr["t"] not in idx:
            continue
        i = idx[tr["t"]]
        ax.plot(i, best["equity"][i][1] / 1e4, marker="^", ms=6, color=UP if tr["pnl"] > 0 else DOWN, ls="none")
    ax.set_title(f"{mdlabel(date)} 1억 계좌 평가금액 · ▲ {best['tf']}분봉 매수 시점(빨강 수익/파랑 손실)", loc="left", color=TEXT, fontsize=12)
    ax.legend(loc="upper left", frameon=False)
    fig.tight_layout()
    stamp(fig, date)
    fig.savefig(out / "sim-equity.png")
    plt.close(fig)

    # 3) 티스토리용 움직이는 그림: 계좌가 시간 따라 움직이고 매수 체결이 찍힘
    fig, ax = plt.subplots(figsize=(8, 4.5), dpi=90)
    allv = [e[1] / 1e4 for a in accs for e in a["equity"]]
    lo, hi = min(allv + [cap / 1e4]), max(allv + [cap / 1e4])
    pad = (hi - lo) * 0.15 or 5
    lines = [ax.plot([], [], color=c, lw=2.2, label=f"{a['tf']}분봉")[0] for a, c in zip(accs, cols)]
    ax.axhline(cap / 1e4, color=MUTED, lw=1, ls="--")
    ax.set_xlim(0, len(t) - 1)
    ax.set_ylim(lo - pad, hi + pad)
    ax.set_xticks(range(0, len(t), step))
    ax.set_xticklabels(t[::step])
    ax.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}만"))
    ax.legend(loc="upper left", frameon=False, ncol=3)
    clock = ax.text(0.99, 0.04, "", transform=ax.transAxes, ha="right", fontsize=20, fontweight="bold", color=GOLD)
    info = ax.text(0.01, 0.04, "", transform=ax.transAxes, ha="left", fontsize=11, color=TEXT)
    ttl = ax.set_title(f"{mdlabel(date)} 1억 단타 시뮬레이션 재생", loc="left", color=TEXT, fontsize=13)
    fig.tight_layout()
    buys = sorted((tr["t"], tr["name"]) for tr in d["trades"] if tr["tf"] == best["tf"])
    frames = list(range(2, len(t) + 1, 4)) + [len(t)] * 12

    def upd(n):
        for ln, a in zip(lines, accs):
            ln.set_data(range(n), [e[1] / 1e4 for e in a["equity"][:n]])
        now = t[n - 1]
        clock.set_text(now)
        last = [b for b in buys if b[0] <= now][-1:] or [None]
        info.set_text(f"{best['tf']}분봉 최근 매수: {last[0][0]} {last[0][1]}" if last[0] else "")
        return lines + [clock, info, ttl]

    FuncAnimation(fig, upd, frames=frames, blit=False).save(out / "sim-anim.gif", writer=PillowWriter(fps=10))
    plt.close(fig)
    print("sim:", *(p.name for p in sorted(out.glob("sim-*"))))


# ---------------- 어제 미국장 카드 ----------------
def us(date, path):
    d = json.loads(Path(path).read_text())
    out = out_dir(date)
    items = d["items"]
    fig = plt.figure(figsize=(12, 6.75), dpi=100)
    fig.text(0.04, 0.9, d.get("title") or f"{mdlabel(date)} 어제 미국장", fontsize=30, fontweight="bold")
    ax = fig.add_axes([0.05, 0.3, 0.9, 0.5])
    names = [i["name"] for i in items]
    rates = [float(i["rate"]) for i in items]
    bars = ax.bar(names, rates, color=[UP if r > 0 else DOWN for r in rates], width=0.55)
    ax.axhline(0, color=LINE)
    ax.grid(axis="x", visible=False)
    ax.tick_params(axis="x", labelsize=15)
    ax.set_yticks([])
    m = max(abs(r) for r in rates) or 1
    ax.set_ylim(-m * 1.5, m * 1.5)
    for b, i, r in zip(bars, items, rates):
        ax.text(b.get_x() + b.get_width() / 2, r + (m * 0.08 if r >= 0 else -m * 0.08), f"{sgn(r, '%', 2)}" + (f"\n{i['price']}" if i.get("price") else ""),
                ha="center", va="bottom" if r >= 0 else "top", fontsize=15, fontweight="bold", color=UP if r > 0 else DOWN)
    for k, line in enumerate((d.get("lines") or [])[:3]):
        fig.text(0.05, 0.2 - k * 0.055, f"• {line}", fontsize=15, color=TEXT)
    stamp(fig, date)
    fig.savefig(out / "us-card.png")
    plt.close(fig)
    print("us:", out / "us-card.png")


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("flow", "sim", "us"):
        print(__doc__)
        sys.exit(1)
    kind, date = sys.argv[1], sys.argv[2]
    {"flow": lambda: flow(date), "sim": lambda: sim(date), "us": lambda: us(date, sys.argv[3])}[kind]()
