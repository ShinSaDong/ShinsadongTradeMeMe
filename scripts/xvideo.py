#!/usr/bin/env python3
"""X(트위터)용 짧은 분석 영상 (1080×1080, 약 13초, MP4) — 금융 매체 스타일 편집 디자인

사용:
  python3 scripts/xvideo.py flow 2026-12-02 /tmp/x.json   # 저녁: 국장 수급 + 1억 단타 시뮬
  python3 scripts/xvideo.py us   2026-12-03 /tmp/us.json  # 아침: 어제 미국장 (charts.py us 와 같은 JSON + 아래 문구)

결과: static/img/daily/<날짜>/x-flow.mp4 · x-flow.png (마지막 장면 정지 그림)
      static/img/daily/<날짜>/x-us.mp4   · x-us.png

숫자는 전부 데이터 파일(flow·sim)이나 예약 작업이 확인한 us.json에서만 가져옵니다.
문구 JSON(예약 작업이 분석 후 작성):
  {"hook": "외국인 1조 샀는데 코스닥은 빠졌다",            # 첫 장면 제목, 26자 이내 (자동 줄바꿈)
   "insight": ["돈은 반도체 대형주로만 갔다", "하이닉스 +3.07%, 개인 1.4조 매도"],  # 각 18자 안팎
   "question": "내일도 대형주 쏠림이 이어질까"}           # 22자 이내
글꼴: scripts/fonts/Pretendard (OFL-1.1)
"""
import json
import subprocess
import sys
import textwrap
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.patches import Rectangle

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
for f in (HERE / "fonts").glob("Pretendard-*.otf"):
    font_manager.fontManager.addfont(str(f))
plt.rcParams.update({"font.family": "Pretendard", "axes.unicode_minus": False})

# ---- 디자인 토큰 ----
FPS = 30
PX = 1080
BG = "#0b0b0d"
INK = "#f4f4f5"
SUB = "#a1a1aa"
DIM = "#5b5b63"
HAIR = "#27272a"
UP = "#ff5a5f"      # 국내 관례: 상승 빨강
DOWN = "#4c8dff"    # 하락 파랑
HERO = "#f5b544"    # 주인공 계열(외국인) 강조색
INST = "#9aa4b8"
INDV = "#6b6b75"
M = 72 / PX         # 좌우 여백
BRAND_KO = "신사동 트레이드미미"
BRAND = "shinsadongtradememe.com"
INV = {"frg": ("외국인", HERO), "ins": ("기관", INST), "ind": ("개인", INDV)}


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** 3


def col(v):
    return UP if v > 0 else (DOWN if v < 0 else SUB)


def num(v, unit="", d=0):
    s = "+" if v > 0 else ("−" if v < 0 else "")
    return f"{s}{abs(v):,.{d}f}{unit}"


def eok(v):
    s = "+" if v > 0 else ("−" if v < 0 else "")
    a = abs(v)
    return f"{s}{a / 10000:.2f}조" if a >= 10000 else f"{s}{a:,.0f}억"


def won(v):
    s = "+" if v > 0 else ("−" if v < 0 else "")
    a = abs(v)
    return f"{s}{a / 1e4:,.0f}만원" if a >= 1e4 else f"{s}{a:,.0f}원"


def dlabel(date):
    import datetime as dt
    d = dt.date.fromisoformat(date)
    return f"{d.year}.{d.month:02d}.{d.day:02d} {'월화수목금토일'[d.weekday()]}"


def wrap(txt, width):
    return textwrap.wrap(txt, width=width, break_long_words=False) or [""]


def bar(fig, x, y, w, h, c, a=1.0, **kw):
    fig.add_artist(Rectangle((x, y), w, h, transform=fig.transFigure, fc=c, ec=kw.pop("ec", "none"), alpha=a, **kw))


class Movie:
    """장면 [(초, 그리기(fig, p, a))] → MP4. p = 장면 진행률 0~1, a = 등장 알파(처음 0.35초 페이드)."""

    def __init__(self, date, name, kicker):
        d = ROOT / "static" / "img" / "daily" / date
        d.mkdir(parents=True, exist_ok=True)
        self.out, self.png, self.date, self.kicker = d / f"{name}.mp4", d / f"{name}.png", date, kicker

    def chrome(self, fig, idx, total, prog):
        fig.clf()
        fig.patch.set_facecolor(BG)
        # 맨 위: 스토리처럼 장면 진행 막대
        gap, y, h = 8 / PX, 1 - 34 / PX, 4 / PX
        w = (1 - 2 * M - gap * (total - 1)) / total
        for i in range(total):
            x = M + i * (w + gap)
            bar(fig, x, y, w, h, HAIR)
            f = 1 if i < idx else (prog if i == idx else 0)
            if f > 0:
                bar(fig, x, y, w * f, h, INK)
        # 머리말
        fig.text(M, 1 - 84 / PX, self.kicker, fontsize=21, color=HERO, fontweight=700, va="center")
        fig.text(1 - M, 1 - 84 / PX, dlabel(self.date), fontsize=21, color=SUB, fontweight=500, va="center", ha="right")
        bar(fig, M, 1 - 116 / PX, 1 - 2 * M, 1.5 / PX, HAIR)
        # 꼬리말
        bar(fig, M, 92 / PX, 1 - 2 * M, 1.5 / PX, HAIR)
        fig.text(M, 56 / PX, BRAND_KO, fontsize=19, color=INK, fontweight=700, va="center")
        fig.text(1 - M, 56 / PX, BRAND, fontsize=18, color=DIM, fontweight=500, va="center", ha="right")

    def render(self, scenes):
        fig = plt.figure(figsize=(PX / 100, PX / 100), dpi=100)
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{PX}x{PX}", "-r", str(FPS),
               "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
               "-movflags", "+faststart", str(self.out)]
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for k, (sec, draw) in enumerate(scenes):
            n = max(2, int(sec * FPS))
            for i in range(n):
                p = i / (n - 1)
                self.chrome(fig, k, len(scenes), p)
                draw(fig, p, ease(i / (0.35 * FPS)))
                fig.canvas.draw()
                proc.stdin.write(fig.canvas.buffer_rgba().tobytes())
        fig.savefig(self.png)
        proc.stdin.close()
        proc.wait()
        plt.close(fig)
        print(self.out.relative_to(ROOT), f"{self.out.stat().st_size / 1e6:.2f}MB")


def T(fig, x, y, s, size, color=INK, w=600, a=1.0, dy=0.0, **kw):
    """글자. dy: 등장 전 아래로 밀린 거리(a가 1이 되면 제자리)"""
    return fig.text(x, y - dy * (1 - a), s, fontsize=size, color=color, fontweight=w, alpha=a, **kw)


def label(fig, y, s, a):
    T(fig, M, y, s, 20, SUB, 600, a)


def takeaway(fig, p, a, spec, title, note):
    label(fig, 0.82, title, a)
    y = 0.7
    for k, line in enumerate(spec["insight"][:2]):
        e = ease(p * 3 - k * 0.5)
        base, fit = (46, 17) if k == 0 else (38, 21)
        size = base if len(line) <= fit else base * fit / len(line)  # 한 줄에 맞게 글자 크기를 줄임
        lines = [line] if size >= 30 else wrap(line, fit)[:2]
        size = max(size, 30) if len(lines) == 1 else base
        for ln in lines:
            bar(fig, M, y - 0.03, 5 / PX, 0.06, HERO if k == 0 else HAIR, e)
            T(fig, M + 0.035, y, ln, size, INK if k == 0 else SUB, 700, e, 0.02, va="center")
            y -= 0.075 if k == 0 else 0.065
        y -= 0.035
    q = ease((p - 0.45) * 2.5)
    bar(fig, M, 0.265, 1 - 2 * M, 0.11, "#141417", q, ec=HAIR, lw=1.5)
    T(fig, M + 0.03, 0.32, "Q.", 32, HERO, 800, q, va="center")
    T(fig, M + 0.085, 0.32, spec.get("question", ""), 32, INK, 700, q, va="center")
    T(fig, M, 0.18, note, 15, DIM, 500, q)


def hook_lines(fig, txt, q):
    for i, ln in enumerate(wrap(txt, 14)[:2]):
        T(fig, M, 0.43 - i * 0.075, ln, 52, INK, 700, q, 0.025, va="center")


# ---------------- 저녁: 국장 수급 + 단타 ----------------
def flow(date, spec):
    d = json.loads((ROOT / "static" / "data" / "daily" / f"{date}.json").read_text())
    fl = [x for x in d["flow"] if x.get("K")]
    t = [x["t"] for x in fl]
    K, Q = d["close"]["K"], d["close"].get("Q") or {}
    keys = ["frg", "ins", "ind"]
    simp = ROOT / "static" / "data" / "sim" / f"{date}.json"
    sim = json.loads(simp.read_text()) if simp.exists() else None
    frg = K.get("frg") or 0
    mv = Movie(date, "x-flow", "KOSPI 수급 리포트")

    def s_hook(fig, p, a):
        label(fig, 0.79, "오늘 코스피 외국인 순매수", a)
        T(fig, M - 0.006, 0.635, eok(round(frg * ease(p * 1.5))), 150, col(frg), 800, a, 0.03, va="center")
        hook_lines(fig, spec["hook"], ease((p - 0.35) * 2.2))
        r = ease((p - 0.55) * 2.5)
        y = 0.215
        kr, qr = K.get("rate") or 0, Q.get("rate") or 0
        T(fig, M, y, "코스피", 24, SUB, 500, r)
        T(fig, M + 0.1, y, num(kr, "%", 2), 24, col(kr), 700, r)
        bar(fig, M + 0.245, y - 0.004, 1.5 / PX, 0.032, HAIR, r)
        T(fig, M + 0.27, y, "코스닥", 24, SUB, 500, r)
        T(fig, M + 0.37, y, num(qr, "%", 2), 24, col(qr), 700, r)

    ys = {k: [f["K"].get(k) or 0 for f in fl] for k in keys}
    lo = min(min(v) for v in ys.values())
    hi = max(max(v) for v in ys.values())
    pad = (hi - lo) * 0.12 or 10

    def s_race(fig, p, a):
        n = max(2, int(len(t) * ease(p * 1.2)))
        label(fig, 0.82, "장중 누적 순매수", a)
        T(fig, M, 0.745, t[n - 1], 64, INK, 800, a, va="center")
        T(fig, M + 0.235, 0.735, "KST", 20, DIM, 600, a, va="center")
        ax = fig.add_axes([M, 0.16, 1 - 2 * M, 0.52])
        ax.set_facecolor(BG)
        for s in ax.spines.values():
            s.set_visible(False)
        ax.axhline(0, color=HAIR, lw=1.5)
        x = list(range(n))
        for k in ["ind", "ins", "frg"]:
            v = ys[k][:n]
            hero = k == "frg"
            if hero:
                ax.fill_between(x, v, 0, color=HERO, alpha=0.12, lw=0)
                ax.plot(n - 1, v[-1], "o", ms=26, color=HERO, alpha=0.18)
            ax.plot(x, v, color=INV[k][1], lw=4 if hero else 2.2, alpha=a, solid_capstyle="round")
            ax.plot(n - 1, v[-1], "o", ms=10 if hero else 7, color=INV[k][1], alpha=a)
            ax.text(n - 1 + len(t) * 0.03, v[-1], f"{INV[k][0]}  {eok(v[-1])}", fontsize=21 if hero else 18,
                    color=INV[k][1] if hero else SUB, fontweight=700 if hero else 600, va="center", alpha=a)
        ax.set_xlim(0, len(t) * 1.38)
        ax.set_ylim(lo - pad, hi + pad)
        ax.set_xticks([])
        ax.set_yticks([])
        ax.grid(False)
        T(fig, M, 0.13, t[0], 15, DIM, 500, a)
        T(fig, M + (1 - 2 * M) / 1.38, 0.13, t[-1], 15, DIM, 500, a, ha="right")

    def s_close(fig, p, a):
        label(fig, 0.82, "마감 기준 투자자별 순매수", a)
        vals = [K.get(k) or 0 for k in keys]
        lim = max(abs(v) for v in vals) or 1
        mid = M + (1 - 2 * M) * 0.5
        span = (1 - 2 * M) * 0.24
        for i, k in enumerate(keys):
            y = 0.72 - i * 0.085
            e = ease(p * 1.8 - i * 0.15)
            v = vals[i]
            T(fig, M, y, INV[k][0], 26, INK if k == "frg" else SUB, 700 if k == "frg" else 500, a, va="center")
            w = span * abs(v) / lim * e
            bar(fig, mid if v >= 0 else mid - w, y - 0.017, w, 0.034, col(v), 0.9 * a)
            T(fig, 1 - M, y, eok(round(v * e)), 28, col(v), 800, a, ha="right", va="center")
        bar(fig, mid, 0.53, 1.5 / PX, 0.23, DIM, a)
        if not sim:
            return
        q = ease((p - 0.3) * 2.2)
        bar(fig, M, 0.47, 1 - 2 * M, 1.5 / PX, HAIR, q)
        T(fig, M, 0.415, "같은 날, 규칙대로 1억 단타를 돌렸다면", 20, SUB, 600, q)
        cw = (1 - 2 * M) / 3
        for i, ac in enumerate(sim["accounts"][:3]):
            x = M + i * cw
            T(fig, x, 0.345, f"{ac['tf']}분봉", 21, SUB, 600, q)
            T(fig, x, 0.27, won(round(ac["pnl"] * q)), 40, col(ac["pnl"]), 800, q, va="center")
            wr = ac["winRate"] if ac["winRate"] is not None else "-"
            T(fig, x, 0.2, f"{num(ac['ret'], '%', 2)} · 승률 {wr}% · {ac['trades']}회", 16, DIM, 500, q)

    def s_take(fig, p, a):
        takeaway(fig, p, a, spec, "오늘의 해석", "투자 권유가 아닙니다 · 장중 1분 수급은 사이트 저장값")

    mv.render([(2.8, s_hook), (3.6, s_race), (3.2, s_close), (3.6, s_take)])


# ---------------- 아침: 어제 미국장 ----------------
def us(date, spec):
    items = spec["items"]
    rates = [float(i["rate"]) for i in items]
    lead = max([i for i in items if "VIX" not in i["name"].upper()] or items, key=lambda i: abs(float(i["rate"])))
    mv = Movie(date, "x-us", "어제 미국장 → 오늘 국장")

    def s_hook(fig, p, a):
        label(fig, 0.79, f"어제 {lead['name']}", a)
        r = float(lead["rate"])
        T(fig, M - 0.006, 0.635, num(r * ease(p * 1.5), "%", 2), 160, col(r), 800, a, 0.03, va="center")
        hook_lines(fig, spec["hook"], ease((p - 0.35) * 2.2))

    def s_rows(fig, p, a):
        label(fig, 0.82, "지수별 등락률", a)
        mx = max(abs(r) for r in rates) or 1
        mid = M + (1 - 2 * M) * 0.5
        span = (1 - 2 * M) * 0.22
        rows = min(len(items), 6)
        for i, (it, r) in enumerate(list(zip(items, rates))[:rows]):
            y = 0.73 - i * 0.095
            e = ease(p * 2 - i * 0.15)
            T(fig, M, y, it["name"], 26, INK, 600, a, va="center")
            w = span * abs(r) / mx * e
            bar(fig, mid if r >= 0 else mid - w, y - 0.017, w, 0.034, col(r), 0.9 * a)
            T(fig, 1 - M, y, num(r * e, "%", 2), 28, col(r), 800, a, ha="right", va="center")
            bar(fig, M, y - 0.047, 1 - 2 * M, 1 / PX, HAIR, a)
        bar(fig, mid, 0.73 - (rows - 1) * 0.095 - 0.03, 1.5 / PX, (rows - 1) * 0.095 + 0.06, DIM, a)

    def s_take(fig, p, a):
        takeaway(fig, p, a, spec, "오늘 국장에서 볼 것", "투자 권유가 아닙니다")

    mv.render([(2.8, s_hook), (3.4, s_rows), (3.6, s_take)])


if __name__ == "__main__":
    if len(sys.argv) < 4 or sys.argv[1] not in ("flow", "us"):
        print(__doc__)
        sys.exit(1)
    kind, date, spec = sys.argv[1], sys.argv[2], json.loads(Path(sys.argv[3]).read_text())
    {"flow": flow, "us": us}[kind](date, spec)
