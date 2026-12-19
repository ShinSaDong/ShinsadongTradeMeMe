# 신사동 블로그 16:00 — 단타 시뮬레이션 글

보드 항목키: `scalp`

1. [common.md](common.md) 0~2단계. 휴장일이면 끝.
2. 시뮬레이션 결과 확인: `static/data/sim/<YYYY-MM-DD>.json`이 있는지 봅니다(평일 15:45 자동 실행).
   없으면 `bash automation/run-workflow.sh daily-sim.yml <YYYYMMDD>`. 그래도 없으면(분봉 부족 등) 실패 처리.
3. 그래프: `python3 scripts/charts.py sim <YYYY-MM-DD>` → `static/img/daily/<날짜>/sim-card.png, sim-equity.png, sim-anim.gif`.
4. WebSearch로 오늘 장 상황을 확인합니다: 코스피·코스닥 종가 등락, 외국인·기관 순매수(장 마감 잠정), 거래대금 상위·급등 테마, 주요 뉴스 2~3개.
5. 글 파일 `content/posts/<YYYY-MM-DD>-scalp-sim.md` (+ 영문 `.en.md`, 숫자 동일):
   ```markdown
   ---
   title: "M/D 1억 단타 시뮬레이션 — <오늘 핵심 한 줄> [외인 매수일|외인 매도일]"
   date: <지금 시각, 예 2026-12-01T15:58:00+09:00>   # 미래 시각이면 사이트에 안 나옴
   description: "<120~160자: 규칙, 분봉별 결과, 잘된/안된 패턴, 시장 배경>"
   tags: ["단타 시뮬레이션", "단타", "외국인", "<그날 키워드>"]
   ---
   ```
   본문 순서:
   - 의견 없으면 첫 줄 "오늘은 시장 분석을 통한 결과입니다." / 있으면 **오늘의 한 줄**(사용자 의견 요지)
   - `![1억 단타 시뮬레이션 결과](/img/daily/<날짜>/sim-card.png)`
   - `## 오늘 적용한 규칙` — 대표 규칙(`primary`, 2026-12-19부터 r4 ④ VI 3분할)을 먼저 밝히고, sim JSON `grid`(그날 포착한 VI 수, 매매 종목·차수별 체결)를 씁니다. ①~③ 참고용으로 dayType, frg(09:30 외국인 순매수), variants의 시간대·분봉, picks도 한 줄로.
   - `## 결과` — 대표 규칙(④, 1분봉 계좌 하나) 표(최종 금액, 손익, 수익률, 거래, 승률, MDD) + `![평가금액](/img/daily/<날짜>/sim-equity.png)`
   - `## 규칙별 비교` (v2, 2026-12-03~) — sim JSON `variants`(r1 ① 기본 · r2 ② +외인 정지 · r3 ③ +3분할)를 분봉별 표로(손익·거래 수). 대표 결과(`primary`, 지금은 ④)가 어느 것인지 밝히고, `gate.log`로 ② 정지·재개 시각과 10분 외국인 변화를 한 줄로, ③ 분할 체결(trades[].legs 개수별 건수·손익)을 한 줄로 씁니다. 세 규칙 중 오늘 무엇이 왜 나았는지 2~3문장. v3(2026-12-19~)부터는 `variants.r4`(④ VI 3분할, 1분봉만, 매매 내역은 sim JSON `grid`)도 표에 한 줄로 넣고 VI 포착·매매 건수를 한 줄로 씁니다.
   - `## 오늘 장 상황` — 4단계 뉴스·수급(출처 언론사 이름)
   - `## 원인` — sim JSON `explain.ko.cause`와 `stats`(패턴·시간대·청산)를 내 말로, 장 상황과 연결
   - `## 법칙과 보완점` — `explain.ko.law` + whatIf(하루 손실 한도 가정) + 사용자 의견
   - `[날짜를 눌러 매수·매도 재생 보기](/scalp-sim/#<날짜>)` 내부 링크
   - 마지막 줄: `*이 글은 정해진 규칙으로 지난 분봉을 다시 돌린 가상 결과이며 투자 권유가 아닙니다.*`
   - 영문판 마지막 줄: `*Translated from the original Korean post. Hypothetical replay with fixed rules — not investment advice.*`
6. 그림·글을 함께 커밋(`post: M/D 단타 시뮬레이션`)하고 push. 공개 주소: `https://shinsadongtradememe.com/posts/<날짜>-scalp-sim/`
7. [tistory-draft.md](tistory-draft.md)로 티스토리 초안(항목키 `tscalp`, 발행 예정 16:15)을 만들어 보드에 넣습니다.
8. [common.md](common.md) 4~6단계.
