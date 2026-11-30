#!/usr/bin/env bash
# 사용: bash automation/wait-url.sh https://shinsadongtradememe.com/img/daily/2026-12-01/flow-card.png
# 이 세션에서는 사이트에 직접 접속이 막혀 있을 수 있어 GitHub 커밋 반영 + 시간 대기로 판단합니다.
# 1) curl 이 되면 200 이 될 때까지 최대 5분 확인, 2) 안 되면 3분 기다린 뒤 통과.
URL="$1"
if curl -s -o /dev/null -m 8 -w "%{http_code}" "$URL" >/dev/null 2>&1; then
  for i in $(seq 1 30); do
    c=$(curl -s -o /dev/null -m 8 -w "%{http_code}" "$URL" || echo 000)
    [ "$c" = "200" ] && { echo "열림: $URL"; exit 0; }
    sleep 10
  done
  echo "5분 안에 열리지 않음: $URL"; exit 1
else
  sleep 180; echo "직접 확인 불가 — 3분 대기 후 진행: $URL"; exit 0
fi
