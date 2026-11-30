#!/usr/bin/env python3
# YYC³ LeisureManage · 「修改即时生效」静态审计(2026-11-30 固化;018 批方法论脚本化)
# 规则:web 页面每个 req(POST/PUT|DELETE) 变更点,其函数块(向后 45 行)内必须有 load 重拉或本地态更新;
#      白名单=已知合规形态(本地乐观更新/仅弹窗反馈/纯无状态页)。
# 用法: python3 scripts/audit-instant-effect.py          # exit=违规数(0=通过)
#      发布前检查单项:web 发布前必跑(防新增页面回退「编辑后需刷新」)
import re, sys, glob, os

ROOT = os.path.join(os.path.dirname(__file__), "..", "apps", "app-leisure-web", "src", "pages")
LOAD = re.compile(r"\b(load[A-Za-z]*|refresh[A-Za-z]*|reload[A-Za-z]*)\s*\(")
MUT = re.compile(r"(?:await|void|\(\)\s*=>|\.then)[^;]{0,60}?req[^;]{0,50}?\('(POST|PUT|DELETE)'")
# 白名单:文件:行号不敏感的形态白名单(函数名/文案锚点;新增合规形态在此登记)
WHITELIST = [
    ("m-chat.tsx", "chat:react"),      # WS/本地乐观更新(setMsgs map)
    ("m-chat.tsx", "retract"),
    ("staff.tsx", "reset-password"),   # 仅弹临时密码,无列表数据变更
]

violations = []
for f in sorted(glob.glob(os.path.join(ROOT, "*.tsx"))):
    base = os.path.basename(f)
    src = open(f, encoding="utf-8").read()
    lines = src.split("\n")
    loads = set(re.findall(r"(?:const|function)\s+(load[A-Za-z]*|refresh[A-Za-z]*|reload[A-Za-z]*)", src))
    if not (loads - {"loadOlder"}):
        continue  # 纯展示/无状态页(登录/统计图表/主题)不适用
    for m in MUT.finditer(src):
        ln = src[:m.start()].count("\n") + 1
        window = "\n".join(lines[ln - 1:ln + 45])
        if LOAD.search(window):
            continue
        if any(base == w[0] and w[1] in window for w in WHITELIST):
            continue
        violations.append(f"{base}:{ln}")

for v in violations:
    print(f"[VIOLATION] {v} — 变更点函数块内未见 load/重拉(若为本地乐观更新/弹窗反馈,请登记白名单)")
print(f"═══ 即时生效审计: {len(violations)} 处违规 ═══")
sys.exit(len(violations))
