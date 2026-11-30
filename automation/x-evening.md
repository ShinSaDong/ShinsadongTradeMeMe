# X 저녁 20:30 — 수급현황과 금일 단타 시뮬레이션

보드 항목키: `xpm` · Buffer 조직 `6b04ff3b9c2402ef90a25a50`, X 채널 `6b05180c8541f09ecb836c3f`

1. [common.md](common.md) 0~2단계. 휴장일이면 끝.
2. 오늘 블로그 글이 있는지 확인: `git pull` 후 `content/posts/<날짜>-flow-journal.md`, `<날짜>-scalp-sim.md`.
   수급일지가 아직 없으면 10분 간격으로 최대 2번 다시 확인하고, 그래도 없으면 데이터만으로 씁니다.
3. 그림: `static/img/daily/<날짜>/flow-card.png`(없으면 `daily-data` 실행 후 `charts.py flow`), `sim-card.png`(없으면 `charts.py sim`).
   두 그림 모두 `wait-url.sh`로 열리는지 확인.
4. 글(280자 이내, 한글 1자=2, 링크 23):
   - 1줄: 오늘 수급 핵심을 "혹할 만한" 숫자 하나로 (예: 외국인 3거래일 만에 +2,926억 순매수 전환)
   - 2~3줄: 지수 등락, 외국인·기관·개인, 단타 시뮬 1억 결과(가장 좋은 분봉 손익)
   - 의견(`xpm`, 없으면 `journal`)이 ready면 판단 태그·시각 한 줄. 없으면 "오늘은 시장 분석을 통한 결과입니다."
   - 마지막 줄: 수급일지 링크 `https://shinsadongtradememe.com/posts/<날짜>-flow-journal/` (없으면 단타 글 링크)
   - 해시태그 0~2개.
5. Buffer `create_post`: mode `customScheduled`, dueAt `<날짜>T20:30:00+09:00`(지났으면 `shareNow`), schedulingType `automatic`,
   assets: flow-card.png, sim-card.png (altText 각각 "오늘 투자자별 순매수와 장중 흐름", "1억 단타 시뮬레이션 결과").
   같은 시각 예약이 이미 있으면 새로 만들지 않습니다.
6. [common.md](common.md) 4~6단계.
