# 장날 자동 게시 — 예약 작업 실행 지침

평일 장날마다 Claude 예약 작업이 이 폴더의 지침을 읽고 실행합니다. 지침을 고치면 다음 실행부터 바로 반영됩니다.

| 시각(KST) | 작업 | 지침 | 결과 |
|---|---|---|---|
| 07:40 → 08:00 게시 | X 아침 — 어제의 미장 시황 정리 | [x-morning.md](x-morning.md) | X(Buffer) 글 + 카드 그림 |
| 15:50 → 16:00 게시 | 신사동 블로그 — 단타 시뮬레이션 | [blog-scalp.md](blog-scalp.md) | 블로그 글(한/영) + 그래프 |
| 16:15 | 티스토리 — 단타 시뮬레이션 | [tistory.md](tistory.md) (`scalp`) | 티스토리 글 + 움직이는 그림 |
| 19:35 → 20:00 게시 | 신사동 블로그 — 수급일지 | [blog-journal.md](blog-journal.md) | 블로그 글(한/영) + 그래프 |
| 20:10 → 20:30 게시 | X 저녁 — 수급현황과 금일 단타 시뮬레이션 | [x-evening.md](x-evening.md) | X(Buffer) 글 + 카드 그림 |
| 20:40 | 티스토리 — 수급일지 | [tistory.md](tistory.md) (`journal`) | 티스토리 글 + 움직이는 그림 |
| 21:50 → 22:00 보고 | 방문자 보고 | [visit-report.md](visit-report.md) | 사용자에게 보고 (게시 없음) |

모든 작업은 먼저 [common.md](common.md)를 따릅니다.
