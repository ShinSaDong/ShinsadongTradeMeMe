# 티스토리 — 단타 시뮬레이션(`scalp`) / 수급일지(`journal`) 상세글

블로그: https://sungs2001.tistory.com · 보드 항목키: 단타 `tscalp`, 수급일지 `tjournal`
이 작업은 **사용자 PC의 Chrome(Claude in Chrome 확장)**으로 글을 씁니다.
- 먼저 보드 `days/<날짜>.items.<tscalp|tjournal>.draft`(블로그 작업이 만들어 둔 초안, [tistory-draft.md](tistory-draft.md))가 있는지 봅니다. 있으면 그 `title`·`html`·`tags`를 그대로 쓰고 3·4단계는 건너뜁니다(3단계 마지막의 쿠팡 배너·대가성 문구는 이때도 html 끝에 붙입니다). 없으면 3·4단계로 직접 만듭니다.
- Chrome이 연결돼 있지 않거나 로그인이 필요하면: 초안이 보드에 있으면 `st`를 `prepared` 그대로 두고 보고 첫 줄을 "📱 PC 연결 안 됨 — 보드에서 복사해 휴대폰으로 발행해 주세요"로 씁니다. 초안도 없으면 [tistory-draft.md](tistory-draft.md)대로 만들어 넣은 뒤 같은 보고를 합니다.

1. [common.md](common.md) 0~2단계. 휴장일이면 끝.
2. 원본: 같은 날 신사동 블로그 글(`content/posts/<날짜>-scalp-sim.md` 또는 `<날짜>-flow-journal.md`)을 `git pull` 후 읽습니다.
   없으면 10분 간격으로 2번까지 기다리고, 그래도 없으면 실패 처리합니다(티스토리는 블로그 글을 바탕으로 씀).
   보드 의견: 티스토리 항목(`tscalp`/`tjournal`)이 ready면 우선, 없으면 블로그 항목(`scalp`/`journal`) 의견을 씁니다.
3. 글 구성 (HTML, 블로그 글보다 더 자세하고 "전문 분석 리포트"처럼):
   - 맨 위 요약 상자(배경색 있는 `<div>`): 오늘 결론 3줄, 판단 태그. 의견 없으면 "오늘은 시장 분석을 통한 결과입니다."
   - 움직이는 그림: `<img src="https://shinsadongtradememe.com/img/daily/<날짜>/sim-anim.gif">` (수급일지는 `flow-anim.gif`)
   - 핵심 그래프: 단타는 `sim-card.png`, `sim-equity.png` / 수급일지는 `flow-card.png`, `flow-line.png` (모두 위 주소 형식, `alt` 넣기)
   - 표: 분봉별 결과 또는 투자자별 순매수·시간대별 수급 (HTML `<table>`)
   - 뉴스·배경, 원인, 법칙(또는 해석), 내일 확인할 것 — 블로그 글 내용을 더 풀어서. 출처 언론사 이름 표기
   - "매수·매도 재생 보기" 링크: `https://shinsadongtradememe.com/scalp-sim/#<날짜>` / 원문 링크: 블로그 글 주소
   - 마지막: "이 글은 개인의 시장 기록이며 투자 권유가 아닙니다."
   - 맨 아래 쿠팡 파트너스 배너와 대가성 문구: 티스토리 최근 글의 본문 하단에 있는 쿠팡 배너(iframe) 블록과
     "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다." 문구를 그대로 넣습니다.
     배너를 찾지 못하면 배너와 문구 둘 다 넣지 않습니다(문구만 넣지 않음).
4. 제목: 단타 `"M/D 1억 단타 시뮬레이션 리포트 — <핵심>"`, 수급일지 `"M/D 수급일지 리포트 — <핵심> [판단]"`. 태그 5개 안팎.
5. Chrome에서 올리기 (skill `chrome-browser` 절차를 먼저 읽기):
   1. `tabs_context_mcp` → 새 탭 → `https://sungs2001.tistory.com/manage/newpost/?type=post`
   2. 로그인 화면이 나오면 로그인하지 말고 위의 "Chrome이 연결돼 있지 않거나" 처리를 따릅니다.
   3. 제목 입력란에 제목 입력. 카테고리는 단타면 `Trade/단타 리포트`, 수급일지면 `Trade/수급일지`를 고릅니다
      (상단 카테고리 선택 상자에서 하위 항목 「단타 리포트」 또는 「수급일지」. 목록에 없으면 `Trade`).
   4. 본문: `javascript_tool`로 TinyMCE에 넣습니다. `setContent`만으로는 저장이 안 된 적이 있으므로
      `const ed=tinymce.activeEditor; ed.focus(); ed.selection.select(ed.getBody(), true); ed.selection.collapse(false); ed.insertContent(html);`
      넣은 뒤 `ed.getContent().length`로 들어갔는지 확인.
   5. 태그 입력, [완료] → 공개 범위 **공개** → [공개 발행]. 확인 창(alert)을 띄우는 버튼은 누르지 않습니다.
   6. 발행 후 글 주소(https://sungs2001.tistory.com/<번호>)를 확인하고 탭을 닫습니다.
   이미 같은 제목의 글이 오늘 있으면 새로 쓰지 않습니다(글 목록 `manage/posts` 확인).
6. [common.md](common.md) 4~6단계.
