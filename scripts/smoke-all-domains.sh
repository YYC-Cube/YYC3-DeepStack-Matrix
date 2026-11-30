#!/bin/bash
# YYC³ LeisureManage · 全域 API 冒烟(2026-11-29 收尾审核;逐分类闭环测试固化)
# 覆盖:Sidebar MENU 全域核心端点(读路径 200/写路径负例 400/守卫 401)
# 用法:bash scripts/smoke-all-domains.sh [BASE]  # BASE 缺省 http://127.0.0.1:3001
#      需账号:SMOKE_ACCOUNT/SMOKE_PASSWORD(缺省 admin/123456;生产用临时冒烟号,跑完即删)
#      生产:SMOKE_ACCOUNT=手机号 bash scripts/smoke-all-domains.sh https://lm.0379.pro
# 输出逐域 PASS/FAIL;exit=FAIL 数
BASE="${1:-http://127.0.0.1:3001}"
API_URL="${BASE%/}/api/v1"
ACCOUNT="${SMOKE_ACCOUNT:-admin}"
PASSWORD="${SMOKE_PASSWORD:-123456}"
PASS=0; FAIL=0

chk() { # chk <名称> <期望码> <实际码>
  if [ "$3" = "$2" ]; then PASS=$((PASS+1)); echo "[PASS] $1 ($3)";
  else FAIL=$((FAIL+1)); echo "[FAIL] $1 (期望 $2 实得 $3)"; fi
}

TOKEN="$(curl -s --max-time 8 -X POST "$API_URL/auth/admin/login" -H 'Content-Type: application/json' -d "{\"account\":\"$ACCOUNT\",\"password\":\"$PASSWORD\"}" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['data']['accessToken'] if d.get('code')==0 else '')" 2>/dev/null)"
if [ -z "$TOKEN" ]; then echo "[FAIL] 登录失败,冒烟中止"; exit 99; fi
AUTH="Authorization: Bearer $TOKEN"
g() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H "$AUTH" "$API_URL$1"; }
# 群 id 动态化(2026-11-30:取首群,不再写死 1;e2e-ui python 脚本仍按 id=1 约定)
GID="$(curl -s --max-time 8 -H "$AUTH" "$API_URL/chat/groups" | python3 -c "
import json,sys
d=json.load(sys.stdin)
rows=(d.get('data') or {})
rows=rows.get('rows') if isinstance(rows,dict) else rows
print(rows[0]['id'] if rows else '')" 2>/dev/null)"
GID="${GID:-1}"

echo "── 档案域 ──"
chk 艺人列表 200 "$(g /artists)"
chk 等级分类 200 "$(g /artist-levels)"
chk 组别分类 200 "$(g /artist-groups)"
chk 包房列表 200 "$(g /store/rooms)"

echo "── 考勤上钟域 ──"
chk 实时状态 200 "$(g /attendance/realtime)"
chk 考勤汇总 200 "$(g "/attendance/summary?businessDate=$(date +%F)")"
chk "汇总缺参负例400" 400 "$(g /attendance/summary)"
chk 进行中场次 200 "$(g /room-sessions?status=OPEN)"

echo "── 台费资金域 ──"
chk 台费规则 200 "$(g /stage-fee-rules)"
chk 台费流水 200 "$(g "/stage-fee/txns?businessDateFrom=2026-01-01&businessDateTo=2026-12-31")"
chk "流水缺参负例400" 400 "$(g /stage-fee/txns)"
chk 分账方案 200 "$(g /split/plans)"
chk 交接班 200 "$(g /handover)"

echo "── 台票/展示域 ──"
chk 台票规则 200 "$(g /ticket-rules)"
chk 展示控制台 200 "$(g /showcase)"

echo "── 扩展域 ──"
chk 客资列表 200 "$(g /customers)"
chk 客资TODO板 200 "$(g /customers/todo-board)"
chk 点单履约队列 200 "$(g "/self-orders?businessDate=2026-01-01")"
chk 服务评价 200 "$(g "/reviews?businessDateFrom=2026-01-01&businessDateTo=2026-12-31")"
chk 预约管理 200 "$(g /bookings)"
chk 商品管理 200 "$(g /goods)"

echo "── 沟通域 ──"
chk 群列表 200 "$(g /chat/groups)"
chk 表情统计 200 "$(g /chat/emoji-stats)"
chk 群成员名单 200 "$(g "/chat/groups/$GID/members")"
chk 读水位列表 200 "$(g "/chat/groups/$GID/read-state")"
chk "建群负例·空名400" 400 "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 -X POST -H "$AUTH" -H 'Content-Type: application/json' -d '{}' "$API_URL/chat/groups")"

echo "── 员工/组织域 ──"
chk 员工列表 200 "$(g /staff/users)"
chk 部门列表 200 "$(g /staff/departments)"
chk 审批列表 200 "$(g /approvals)"
chk 通告列表 200 "$(g /notices)"

echo "── 报表域 ──"
chk 双轨对账 200 "$(g "/reports/recon?businessDate=$(date +%F)")"
chk "对账缺参负例400" 400 "$(g /reports/recon)"
chk 客资跟进统计 200 "$(g /reports/customer-followups)"
chk 日报三数 200 "$(g /customers/daily-summary)"
chk 分账月报 200 "$(g /split/balance)"

echo "── 守卫/负例 ──"
chk 无token 401 401 "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "$API_URL/customers")"
chk 坏token 401 401 "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 -H 'Authorization: Bearer bad' "$API_URL/customers")"
chk 指标公开 200 200 "$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "$API_URL/metrics")"

echo "═══ 全域冒烟结果: PASS=$PASS FAIL=$FAIL ═══"
exit "$FAIL"
