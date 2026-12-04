#!/bin/bash
# YYC³ LeisureManage · 告警触达 macOS 通知桥(2026-12-04;launchd com.yyc3.leisure-alert-notify 每 2 分钟)
# 逻辑:NAS prometheus(容器内 9090,宿主未映射)→ ssh 免密 docker exec wget 取 firing 告警
#      → Leisure* 前缀新触发项 → macOS 桌面通知(状态文件 ~/.yyc3/leisure-alerts.state 去重;恢复静默移除)
# 用途:企微/钉钉 webhook 地址未配置期间的通知兜底;地址配置后本桥保留为桌面二线。
# 退出:0=正常(含无告警);prometheus 不可达静默退出(掉线由 watchdog/nas-health-check 覆盖,不重复打扰)
NAS="${NAS45_HOST:-100.65.172.88}"
STATE="$HOME/.yyc3/leisure-alerts.state"
mkdir -p "$(dirname "$STATE")" 2>/dev/null || true

JSON="$(ssh -o BatchMode=yes -o ConnectTimeout=8 YYC3@$NAS "/Volume3/@apps/DockerEngine/dockerd/bin/docker exec yyc3-prometheus wget -qO- http://127.0.0.1:9090/api/v1/alerts" 2>/dev/null)"
[ -z "$JSON" ] && exit 0

FIRING="$(printf '%s' "$JSON" | python3 -c "
import json,sys
try:
    d=json.load(sys.stdin)
except Exception:
    sys.exit(0)
for a in d.get('data',{}).get('alerts',[]):
    if a.get('state')=='firing' and str(a.get('labels',{}).get('alertname','')).startswith('Leisure'):
        name=str(a['labels'].get('alertname',''))
        desc=str(a.get('annotations',{}).get('summary',''))
        print(name+'|'+desc)
" 2>/dev/null)"

touch "$STATE"
while IFS= read -r line; do
  [ -z "$line" ] && continue
  name="${line%%|*}"
  desc="${line#*|}"
  if ! grep -qxF "$name" "$STATE" 2>/dev/null; then
    echo "$name" >> "$STATE"
    osascript -e "display notification \"${desc//\"/}\" with title \"🚨 YYC³ ${name}\" sound name \"Submarine\"" >/dev/null 2>&1
  fi
done <<< "$FIRING"

# state 重写为当前 firing 名单(恢复的静默移除;新触发的下轮不会再响)
printf '%s\n' "$FIRING" | grep -v '^$' | cut -d'|' -f1 | sort -u > "$STATE" 2>/dev/null || true
exit 0
