# 신사동 블로그 20:00 — 수급일지

보드 항목키: `journal`

1. [common.md](common.md) 0~2단계. 휴장일이면 끝.
2. 데이터: `bash automation/run-workflow.sh daily-data.yml <YYYYMMDD>` → `static/data/daily/<날짜>.json`
   (flow: 5분 간격 코스피·코스닥 등락률과 개인·외국인·기관 누적 순매수(억원), close: 마감값, top: 거래대금 상위)
3. 그래프: `python3 scripts/charts.py flow <날짜>` → `flow-card.png, flow-line.png, flow-anim.gif`
4. 기존 수급일지 형식을 그대로 따릅니다: 저장소의 `content/posts/2026-11-23-flow-journal.md`를 먼저 읽고 구조·문체를 맞춥니다.
   (스킬 `daily-flow-journal`의 2~5-1단계와 같음. 단, 이 작업은 사용자 승인 없이 바로 게시합니다 — 사용자가 예약 게시를 요청함)
   - WebSearch: 종가·등락률·장중 고저, 투자자별 확정 순매수, 전날 미국장·VIX·환율, 그날 주요 뉴스, 삼성전자·SK하이닉스 등 대형주
   - 판단 태그: 사용자 의견(`journal`, ready)에 있으면 그대로. 없으면 데이터로 정하되 "[관전]/[관망]/[매수 검토]/[매도 우위]" 중 하나를 쓰고 첫 줄에 "오늘은 시장 분석을 통한 결과입니다."
   - 시간대별 수급 표: daily JSON의 flow에서 09:05, 09:30, 10:00, 11:00, 13:00, 14:00, 15:00, 마감을 골라 "사이트 저장값"으로 표시
   - 그림: `![수급 한눈에](/img/daily/<날짜>/flow-card.png)`를 "오늘 숫자" 위에, `![장중 흐름](/img/daily/<날짜>/flow-line.png)`을 시간대별 표 위에
   - 같은 날 단타 시뮬레이션 글이 있으면 "오늘의 단타 시뮬레이션" 한 줄 요약 + 링크 `/posts/<날짜>-scalp-sim/`
   - 내부 링크 1개 이상(/market/, /dashboard/, /scalp-sim/)
5. `content/posts/<날짜>-flow-journal.md` + `.en.md`, date는 지금 시각. 커밋 `post: M/D 수급일지`, push.
   공개 주소 `https://shinsadongtradememe.com/posts/<날짜>-flow-journal/`
6. [tistory-draft.md](tistory-draft.md)로 티스토리 초안(항목키 `tjournal`, 발행 예정 20:40)을 만들어 보드에 넣습니다.
7. [common.md](common.md) 4~6단계.
