# X 아침 08:00 — 어제의 미장 시황 정리

보드 항목키: `xam` · Buffer 조직 `6b04ff3b9c2402ef90a25a50`, X 채널 `6b05180c8541f09ecb836c3f`(SadongShin)

1. [common.md](common.md) 0~2단계. 휴장일이면 끝.
2. WebSearch로 어제(미국 현지 기준 직전 거래일) 미국장을 확인합니다. 종목·주제마다 따로 검색합니다.
   - 다우, S&P500, 나스닥, 필라델피아 반도체지수 종가 등락률(가능하면 종가), VIX, 미 10년물 금리, 원/달러(또는 달러인덱스)
   - 시장을 움직인 뉴스 2~3개(실적, 지표, 연준, 대형 기술주)
   - 오늘 국장에 미칠 영향(반도체·2차전지 등 관련 업종, 야간 선물이 확인되면)
   - 미국이 휴장이었으면 그 사실을 쓰고 아시아·선물 위주로 씁니다.
3. 카드 그림: 확인한 숫자로 `/tmp/us.json`을 만들고
   `python3 scripts/charts.py us <오늘 YYYY-MM-DD> /tmp/us.json`
   - items: 다우, S&P500, 나스닥, 필라델피아 반도체, VIX (확인 못 한 항목은 빼기). price는 확인됐을 때만.
   - title: `"M/D(요일) 어제 미국장"`, lines: 핵심 2~3줄(각 22자 안팎).
   - `static/img/daily/<날짜>/us-card.png`를 커밋·push → `bash automation/wait-url.sh https://shinsadongtradememe.com/img/daily/<날짜>/us-card.png`
4. 글(280자 이내, 한글 1자=2, 링크 23으로 계산):
   - 1줄: 한 줄 요약 + 이모지 0~1개
   - 2~4줄: 지수·핵심 원인, 오늘 국장 포인트
   - 의견(`xam`)이 `ready`면 사용자 시각을 한 줄로 반영. 없으면 "오늘은 시장 분석을 통한 결과입니다." 한 줄.
   - 마지막 줄: 자세한 내용은 블로그 → `https://shinsadongtradememe.com/`
   - 해시태그 0~2개(#미국증시 #국장 등). 편한 존댓말(…네요/…봅니다).
5. Buffer `create_post`: channelId 위 값, schedulingType `automatic`, mode `customScheduled`, dueAt `<오늘>T08:00:00+09:00`
   (이미 08:00이 지났으면 mode `shareNow`), assets `[{image:{url:"<us-card.png 주소>", metadata:{altText:"어제 미국 증시 지수 등락률"}}}]`.
   그림이 안 붙으면 글만 올립니다. 올리기 전에 `list_posts`로 같은 시각 예약이 이미 있는지 확인합니다.
6. [common.md](common.md) 4~6단계 (ln: Buffer 게시물 주소가 없으면 `https://x.com/SadongShin`).
