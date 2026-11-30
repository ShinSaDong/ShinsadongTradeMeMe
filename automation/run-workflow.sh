#!/usr/bin/env bash
# 사용: bash automation/run-workflow.sh daily-data.yml 20261201
# GitHub Actions 워크플로를 실행하고 끝날 때까지(최대 12분) 기다린 뒤 저장소를 pull 합니다.
set -euo pipefail
WF="$1"; D="${2:-}"; R="ShinSaDong/ShinsadongTradeMeMe"
case "$WF" in daily-sim.yml) KEY=dates ;; *) KEY=date ;; esac
since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
gh api -X POST "repos/$R/actions/workflows/$WF/dispatches" -f ref=main -f "inputs[$KEY]=$D" >/dev/null
id=""
for i in $(seq 1 20); do
  sleep 6
  id=$(gh api "repos/$R/actions/workflows/$WF/runs?per_page=5&event=workflow_dispatch" --jq "[.workflow_runs[] | select(.created_at >= \"$since\")][0].id // empty" || true)
  [ -n "$id" ] && break
done
[ -z "$id" ] && { echo "실행을 찾지 못함"; exit 1; }
for i in $(seq 1 72); do
  s=$(gh api "repos/$R/actions/runs/$id" --jq '.status + " " + (.conclusion // "")')
  case "$s" in completed*) echo "$WF $id: $s"; break ;; esac
  sleep 10
done
git -C "$(dirname "$0")/.." pull -q --rebase origin main
case "$s" in "completed success") exit 0 ;; *) exit 2 ;; esac
