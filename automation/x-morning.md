# X 아침 08:00 — 어제 미국장 → 오늘 국장 포인트 (움직이는 영상)

보드 항목키: `xam` · Buffer 조직 `6b04ff3b9c2402ef90a25a50`, X 채널 `6b05180c8541f09ecb836c3f`(SadongShin)

목표: 출근길에 10초 만에 "어제 미국장이 오늘 국장에 뭘 뜻하나"를 알려 주는 **짧은 분석 1개 + 영상**.

1. [common.md](common.md) 0~2단계. 휴장일이면 끝.
2. WebSearch로 어제(미국 현지 기준 직전 거래일) 미국장을 확인합니다. 종목·주제마다 따로 검색합니다.
   - 다우, S&P500, 나스닥, 필라델피아 반도체지수, VIX 등락률(가능하면 종가), 미 10년물 금리, 원/달러(또는 달러인덱스)
   - 시장을 움직인 뉴스 2~3개(실적, 지표, 연준, 대형 기술주)
   - 오늘 국장에 미칠 영향(반도체·2차전지 등 관련 업종, 야간 선물이 확인되면)
   - 미국이 휴장이었으면 그 사실을 쓰고 아시아·선물 위주로 씁니다(영상은 건너뛰고 기존 카드나 글만).
3. **관점 하나 정하기.** 어제 미국장에서 국장과 가장 직결되는 한 가지(예: 반도체지수만 급락, 금리 급등, 엔비디아 실적)를 고릅니다.
4. **그림·영상 만들기.** 확인한 숫자로 `/tmp/us.json`을 만듭니다.
   ```
   {"title":"M/D(요일) 어제 미국장", "items":[{"name":"다우","rate":0.52,"price":"44,910"}, ...],
    "lines":["카드용 요약 1","카드용 요약 2"],
    "hook":"<반전·질문형 제목 26자 이내>", "insight":["<원인 17자 안팎>","<오늘 국장 포인트 21자 안팎>"], "question":"<댓글 유도 질문 20자 이내>"}
   python3 scripts/charts.py us <오늘> /tmp/us.json      # us-card.png
   python3 scripts/xvideo.py us <오늘> /tmp/us.json      # x-us.mp4, x-us.png
   ```
   - items 이름은 짧게: 다우, S&P500, 나스닥, 반도체(SOX), VIX. 확인 못 한 항목은 빼고, price는 확인됐을 때만.
   - 한 장면을 뽑아(`ffmpeg -ss 8 -i ... -frames:v 1 /tmp/chk.png`) Read로 보고, 글자가 넘치면 문구를 줄여 다시 만듭니다.
   - 세 파일을 커밋·push → `wait-url.sh`로 `x-us.mp4` 주소가 열리는지 확인.
5. **글 (본문 280자 이내, 한글 1자=2).** 링크는 본문에 넣지 않습니다.
   - 1줄(훅): 숫자 하나 + 오늘 국장과의 연결. 예) "반도체지수 -2.1%. 오늘 하이닉스가 시험대입니다."
   - 2~3줄(분석): 원인 한 문장, 오늘 볼 업종·지표 한 문장. 전문가 말투로 짧게.
   - 의견(`xam`)이 ready면 그 시각을 분석 줄에 녹입니다. 없으면 맨 끝에 "오늘은 시장 분석을 통한 결과입니다."
   - 마지막 줄: 찬반이 갈리는 질문 하나. 해시태그 0~1개(#미국증시 또는 #국장). 낚시성 표현 금지.
6. **Buffer `create_post` (스레드 2개).** channelId 위 값, schedulingType `automatic`, mode `customScheduled`, dueAt `<오늘>T08:00:00+09:00`(지났으면 `shareNow`).
   - `text` = 본문, `assets` = `[{video:{url:"https://shinsadongtradememe.com/img/daily/<오늘>/x-us.mp4", metadata:{title:"<오늘> 어제 미국장 요약"}}}]`
   - `metadata.twitter.thread` = 1) `{text:<본문과 똑같이>, assets:<같은 video>}` 2) `{text:"📊 지수별 숫자 카드와 지난 수급일지 → https://shinsadongtradememe.com/"}`
   - 영상이 거부되면 assets를 `us-card.png` 이미지(altText "어제 미국 증시 지수 등락률")로 바꿔 한 번 다시 시도합니다.
   - 올리기 전에 `list_posts`로 같은 시각 예약이 이미 있으면 새로 만들지 않습니다.
7. [common.md](common.md) 4~6단계 (ln: Buffer 게시물 주소가 없으면 `https://x.com/SadongShin`). 보고에 고른 관점 한 줄을 적습니다.
