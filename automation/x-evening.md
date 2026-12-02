# X 저녁 20:30 — 수급 분석 + 1억 단타 시뮬 (움직이는 영상)

보드 항목키: `xpm` · Buffer 조직 `6b04ff3b9c2402ef90a25a50`, X 채널 `6b05180c8541f09ecb836c3f`

목표: 피드에서 손가락을 멈추게 하는 **짧고 전문적인 분석 1개 + 10초 영상**. 숫자 나열이 아니라 "오늘 돈이 어디로 갔고, 그게 뭘 뜻하는지"를 한 가지 관점으로 말합니다.

1. [common.md](common.md) 0~2단계. 휴장일이면 끝.
2. 오늘 블로그 글이 있는지 확인: `git pull` 후 `content/posts/<날짜>-flow-journal.md`, `<날짜>-scalp-sim.md`.
   수급일지가 아직 없으면 10분 간격으로 최대 2번 다시 확인하고, 그래도 없으면 데이터만으로 씁니다.
   `static/data/daily/<날짜>.json`이 없으면 `daily-data` 워크플로를 먼저 돌립니다.
3. **관점 하나 정하기 (분석).** 데이터(`close`, `flow`, `top`, 시뮬)와 WebSearch(오늘 장 마감 기사 1~2개)로 아래 중 가장 강한 것 하나를 고릅니다.
   - 엇갈림: 외국인 대량 매수인데 지수·코스닥은 약함(또는 반대)
   - 쏠림: 거래대금 상위가 한 업종(반도체 등)에 몰림
   - 전환: 외국인·기관이 며칠 만에 방향을 바꿈(이전 날짜 JSON과 비교해 확인된 경우만)
   - 장중 반전: 오전과 오후 수급 방향이 뒤집힘(flow에서 확인)
   - 단타 시뮬 결과가 이 장세에 대해 말해 주는 것(예: 쏠림 장에서 1분봉만 수익)
4. **영상 만들기.** 문구 JSON을 쓰고 영상을 만듭니다(hook 26자 이내, insight 첫 줄 17자·둘째 줄 21자 안팎, question 20자 이내, 숫자는 데이터에서 확인된 것만).
   ```
   /tmp/x.json = {"hook":"<반전·질문형 제목>", "insight":["<원인 한 줄>","<근거 숫자 한 줄>"], "question":"<댓글 유도 질문>"}
   python3 scripts/xvideo.py flow <날짜> /tmp/x.json
   ```
   - 결과 `static/img/daily/<날짜>/x-flow.mp4`(약 13초)와 `x-flow.png`를 커밋·push 하고 `wait-url.sh`로 두 주소가 열리는지 확인합니다.
   - 만들기 전에 `ffmpeg -ss 8 -i ... -frames:v 1 /tmp/chk.png`로 한 장면을 뽑아 Read로 보고, 글자가 넘치거나 겹치면 문구를 줄여 다시 만듭니다.
5. **글 (본문 280자 이내, 한글 1자=2).** 링크는 본문에 넣지 않습니다(X가 외부 링크 글의 노출을 줄임). 형식:
   - 1줄(훅): 숫자 하나 + 반전. 예) "외국인 9,563억 샀는데 코스닥은 빠졌습니다."
   - 2~3줄(분석): 왜 그런지 한 문장, 근거 숫자 한 문장. 전문가 말투로 짧게(…입니다/…봅니다). 형용사·감탄 줄이기.
   - 의견(`xpm`, 없으면 `journal`)이 ready면 그 판단을 분석 줄에 녹입니다. 없으면 맨 끝에 "오늘은 시장 분석을 통한 결과입니다."
   - 마지막 줄: 답하고 싶어지는 질문 하나(찬반이 갈리는 것). 예) "내일도 대형주 쏠림, 이어질까요?"
   - 해시태그 0~1개(#국장 또는 #코스피). 이모지 0~1개. 낚시성 표현("충격", "역대급") 금지.
6. **Buffer `create_post` (스레드 2개).**
   - `text` = 본문, `assets` = `[{video:{url:"https://shinsadongtradememe.com/img/daily/<날짜>/x-flow.mp4", metadata:{title:"<날짜> 국장 수급 분석"}}}]`
   - `metadata.twitter.thread` = 
     1) `{text:<본문과 똑같이>, assets:<위와 같은 video>}`
     2) `{text:"📊 오늘 수급일지 전체 → https://shinsadongtradememe.com/posts/<날짜>-flow-journal/\n⚡ 1억 단타 시뮬 → https://shinsadongtradememe.com/posts/<날짜>-scalp-sim/"}` (없는 글의 줄은 뺌)
   - mode `customScheduled`, dueAt `<날짜>T20:30:00+09:00`(지났으면 `shareNow`), schedulingType `automatic`.
   - 영상이 거부되면 같은 구성으로 assets만 `x-flow.png` + `flow-card.png` 이미지 2장(altText "오늘 수급 분석 요약", "투자자별 순매수와 장중 흐름")으로 바꿔 한 번 다시 시도합니다.
   - 올리기 전에 `list_posts`로 같은 시각 예약이 이미 있으면 새로 만들지 않습니다.
7. [common.md](common.md) 4~6단계. 보고에 고른 관점 한 줄과 영상 주소를 함께 적습니다.
