#!/usr/bin/env python3
"""X(트위터)용 짧은 분석 영상 (1080×1080, 약 10초, MP4) — 피드에서 눈에 띄도록 움직이는 그래픽

사용:
  python3 scripts/xvideo.py flow 2026-12-02 /tmp/x.json   # 저녁: 국장 수급 + 1억 단타 시뮬
  python3 scripts/xvideo.py us   2026-12-03 /tmp/us.json  # 아침: 어제 미국장 (charts.py us 와 같은 JSON + 아래 문구)

결과: static/img/daily/<날짜>/x-flow.mp4 · x-flow.png (마지막 장면 정지 그림)
      static/img/daily/<날짜>/x-us.mp4   · x-us.png

숫자는 전부 데이터 파일(flow·sim)이나 예약 작업이 확인한 us.json에서만 가져옵니다.
문구 JSON(예약 작업이 분석 후 작성, 각 22자 안팎):
  {"hook": "외국인 9,563억 샀는데 코스닥은 빠졌다",   # 첫 장면 큰 제목 (질문·반전형)
   "insight": ["반도체 쏠림: 하이닉스 +3.07%", "돈은 대형주로만 갔다"],   # 마지막 장면 핵심 2줄
   "question": "내일도 대형주만 갈까?"}                 # 마지막 줄 (댓글 유도 질문)
us.json 은 charts.py us 형식 그대로에 위 세 키를 더합니다.
"""
import json
import subprocess
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import koreanize_matplotlib  # noqa: F401
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from charts import BG, BRAND, DOWN, GOLD, GREEN, INV, LINE, MUTED, ROOT, SKY, TEXT, UP, VIOLET, eok, mdlabel, out_dir, sgn, won  # noqa: E402

FPS = 24
W = H = 10.8  # inch × 100 dpi = 1080px
ACCENT = GOLD


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** 3


def col(v):
    return UP if v > 0 else (DOWN if v < 0 else TEXT)


class Movie:
    """장면 목록 [(초, 그리기함수(fig, p))] 을 MP4로. p는 장면 안 진행률 0~1."""

    def __init__(self, date, name):
        self.out = out_dir(date) / f"{name}.mp4"
        self.png = out_dir(date) / f"{name}.png"
        self.date = date

    def frame_base(self, fig, tag):
        fig.clf()
        fig.patch.set_facecolor(BG)
        # 위쪽 띠 + 아래 브랜드
        fig.add_artist(FancyBboxPatch((0.05, 0.925), 0.9, 0.045, boxstyle="round,pad=0.004,rounding_size=0.01",
                                      transform=fig.transFigure, fc="#161b22", ec=LINE))
        fig.text(0.07, 0.947, tag, fontsize=19, color=ACCENT, fontweight="bold", va="center")
        fig.text(0.93, 0.947, mdlabel(self.date), fontsize=19, color=MUTED, va="center", ha="right")
        fig.text(0.5, 0.03, BRAND, fontsize=16, color=MUTED, ha="center")

    def render(self, scenes, tag):
        fig = plt.figure(figsize=(W, H), dpi=100)
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", "1080x1080", "-r", str(FPS),
               "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
               "-movflags", "+faststart", str(self.out)]
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for sec, draw in scenes:
            n = max(1, int(sec * FPS))
            for i in range(n):
                self.frame_base(fig, tag)
                draw(fig, i / (n - 1) if n > 1 else 1.0)
                fig.canvas.draw()
                proc.stdin.write(fig.canvas.buffer_rgba().tobytes())
        fig.savefig(self.png)  # 마지막 장면 = 정지 그림(썸네일·대체용)
        proc.stdin.close()
        proc.wait()
        plt.close(fig)
        print(self.out.relative_to(ROOT), f"{self.out.stat().st_size / 1e6:.2f}MB")


def big_text(fig, txt, y, size, color=TEXT, p=1.0, weight="bold"):
    """아래에서 살짝 올라오며 나타나는 글자"""
    e = ease(p)
    fig.text(0.5, y - 0.03 * (1 - e), txt, fontsize=size, color=color, ha="center", va="center", fontweight=weight, alpha=e)


def wrap_lines(fig, lines, y0, p, size=34, gap=0.085, color=TEXT):
    for k, ln in enumerate(lines):
        big_text(fig, ln, y0 - k * gap, size, color, p * len(lines) * 1.2 - k)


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
    m = Movie(date, "x-flow")

    def s_hook(fig, p):  # 1) 큰 숫자 카운트업 + 반전 제목
        fig.text(0.5, 0.76, "오늘 코스피 외국인 순매수", fontsize=30, color=MUTED, ha="center")
        v = frg * ease(p * 1.4)
        fig.text(0.5, 0.6, eok(round(v)), fontsize=118, color=col(frg), ha="center", va="center", fontweight="bold")
        big_text(fig, spec["hook"], 0.38, 40, TEXT, (p - 0.45) * 2.2)
        big_text(fig, f"코스피 {sgn(K.get('rate'), '%', 2)}  ·  코스닥 {sgn(Q.get('rate'), '%', 2)}", 0.28, 28, MUTED, (p - 0.6) * 2.5,
                 weight="normal")

    def s_race(fig, p):  # 2) 장중 누적 순매수 선이 시간 따라 그려짐
        n = max(2, int(len(t) * ease(p * 1.15)))
        fig.text(0.07, 0.86, "장중 누적 순매수 흐름", fontsize=34, fontweight="bold")
        fig.text(0.93, 0.86, t[n - 1], fontsize=40, color=ACCENT, fontweight="bold", ha="right")
        ax = fig.add_axes([0.1, 0.14, 0.84, 0.64])
        ys = {k: [f["K"].get(k) or 0 for f in fl] for k in keys}
        lo = min(min(v) for v in ys.values())
        hi = max(max(v) for v in ys.values())
        pad = (hi - lo) * 0.15 or 10
        for k in keys:
            ax.plot(range(n), ys[k][:n], color=INV[k][1], lw=5 if k == "frg" else 3)
            ax.plot(n - 1, ys[k][n - 1], "o", ms=13, color=INV[k][1])
            ax.text(n - 1 + len(t) * 0.015, ys[k][n - 1], f"{INV[k][0]} {eok(ys[k][n - 1])}", fontsize=20, color=INV[k][1],
                    va="center", fontweight="bold")
        ax.axhline(0, color=LINE, lw=1.5)
        ax.set_xlim(0, len(t) * 1.32)
        ax.set_ylim(lo - pad, hi + pad)
        ax.set_xticks([])
        ax.tick_params(axis="y", labelsize=16)
        ax.grid(axis="x", visible=False)

    def s_bars(fig, p):  # 3) 최종 막대 + 1억 단타
        fig.text(0.07, 0.86, "마감 기준 누가 샀나", fontsize=34, fontweight="bold")
        vals = [K.get(k) or 0 for k in keys]
        lim = max(abs(v) for v in vals) or 1
        ax = fig.add_axes([0.2, 0.47, 0.72, 0.34])
        e = ease(p * 1.6)
        ax.barh([INV[k][0] for k in keys][::-1], [v * e for v in vals[::-1]], color=[col(v) for v in vals[::-1]], height=0.6)
        for i, v in enumerate(vals[::-1]):
            ax.text(v * e + (lim * 0.06 if v >= 0 else -lim * 0.06), i, eok(round(v * e)), va="center",
                    ha="left" if v >= 0 else "right", fontsize=26, fontweight="bold", color=col(v))
        ax.axvline(0, color=LINE, lw=1.5)
        ax.set_xlim(-lim * 1.9, lim * 1.9)
        ax.set_xticks([])
        ax.tick_params(axis="y", labelsize=24, length=0)
        ax.grid(False)
        for s in ax.spines.values():
            s.set_visible(False)
        if sim:
            best = max(sim["accounts"], key=lambda a: a["pnl"])
            q = ease((p - 0.35) * 2)
            fig.text(0.07, 0.36, "규칙대로 1억 굴렸다면 (단타 시뮬)", fontsize=26, color=MUTED, alpha=q)
            for i, a in enumerate(sim["accounts"]):
                x = 0.07 + i * 0.3
                fig.text(x, 0.27, f"{a['tf']}분봉", fontsize=22, color=[GOLD, SKY, VIOLET][i % 3], alpha=q, fontweight="bold")
                fig.text(x, 0.19, won(round(a["pnl"] * q)), fontsize=34, color=col(a["pnl"]), alpha=q, fontweight="bold")
                fig.text(x, 0.13, f"{sgn(a['ret'], '%', 2)} · 승률 {a['winRate'] if a['winRate'] is not None else '-'}%",
                         fontsize=18, color=MUTED, alpha=q)

    def s_take(fig, p):  # 4) 결론 2줄 + 질문
        fig.text(0.5, 0.8, "한 줄 정리", fontsize=30, color=ACCENT, ha="center", fontweight="bold", alpha=ease(p * 4))
        wrap_lines(fig, spec["insight"][:2], 0.64, p * 1.3, size=42)
        big_text(fig, spec.get("question", ""), 0.34, 38, GREEN, (p - 0.5) * 2.5)
        big_text(fig, "투자 권유 아님 · 데이터: 사이트 저장값", 0.1, 18, MUTED, (p - 0.6) * 3, weight="normal")

    m.render([(2.8, s_hook), (3.4, s_race), (3.0, s_bars), (3.3, s_take)], "국장 수급 리포트")


# ---------------- 아침: 어제 미국장 ----------------
def us(date, spec):
    items = spec["items"]
    m = Movie(date, "x-us")
    rates = [float(i["rate"]) for i in items]
    lead = max([i for i in items if "VIX" not in i["name"].upper()] or items, key=lambda i: abs(float(i["rate"])))

    def s_hook(fig, p):
        fig.text(0.5, 0.76, f"어제 미국장 · {lead['name']}", fontsize=30, color=MUTED, ha="center")
        r = float(lead["rate"])
        fig.text(0.5, 0.6, sgn(r * ease(p * 1.4), "%", 2), fontsize=130, color=col(r), ha="center", va="center", fontweight="bold")
        big_text(fig, spec["hook"], 0.38, 40, TEXT, (p - 0.45) * 2.2)

    def s_bars(fig, p):
        fig.text(0.07, 0.86, "지수별 등락률", fontsize=34, fontweight="bold")
        ax = fig.add_axes([0.08, 0.22, 0.86, 0.56])
        mx = max(abs(r) for r in rates) or 1
        for i, (it, r) in enumerate(zip(items, rates)):
            e = ease(p * 1.8 - i * 0.18)
            ax.bar(i, r * e, color=col(r), width=0.6)
            ax.text(i, r * e + (mx * 0.08 if r >= 0 else -mx * 0.08), sgn(r * e, "%", 2), ha="center",
                    va="bottom" if r >= 0 else "top", fontsize=26, fontweight="bold", color=col(r), alpha=e)
        ax.axhline(0, color=LINE, lw=1.5)
        ax.set_xticks(range(len(items)))
        ax.set_xticklabels([i["name"] for i in items], fontsize=22)
        ax.set_yticks([])
        ax.set_ylim(-mx * 1.6, mx * 1.6)
        ax.grid(False)

    def s_take(fig, p):
        fig.text(0.5, 0.8, "오늘 국장 포인트", fontsize=30, color=ACCENT, ha="center", fontweight="bold", alpha=ease(p * 4))
        wrap_lines(fig, spec["insight"][:2], 0.64, p * 1.3, size=42)
        big_text(fig, spec.get("question", ""), 0.34, 38, GREEN, (p - 0.5) * 2.5)

    m.render([(2.8, s_hook), (3.4, s_bars), (3.3, s_take)], "어제 미국장 요약")


if __name__ == "__main__":
    if len(sys.argv) < 4 or sys.argv[1] not in ("flow", "us"):
        print(__doc__)
        sys.exit(1)
    kind, date, spec = sys.argv[1], sys.argv[2], json.loads(Path(sys.argv[3]).read_text())
    {"flow": flow, "us": us}[kind](date, spec)
