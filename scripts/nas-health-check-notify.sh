#!/bin/bash
# YYC³ NAS 45 · 自检通知包装(2026-11-29 重建;launchd com.yyc3.nas-health-check 每小时调用)
# 逻辑:跑 nas-health-check.sh → FAIL>0 时 macOS 通知(标题+前两条异常) → exit=FAIL 数
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$("$SCRIPT_DIR/nas-health-check.sh" 2>/dev/null)"
CODE=$?
FAILS="$(printf '%s\n' "$OUT" | grep -c '\[FAIL\]')"
if [ "${FAILS:-0}" -gt 0 ]; then
  FIRST="$(printf '%s\n' "$OUT" | grep '\[FAIL\]' | head -2 | tr '\n' ' ')"
  osascript -e "display notification \"NAS 自检 ${FAILS} 项异常: ${FIRST}\" with title \"YYC³ NAS 45 健康自检\" sound name \"Submarine\"" >/dev/null 2>&1
fi
exit "$CODE"
