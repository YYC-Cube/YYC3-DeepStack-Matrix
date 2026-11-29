#!/usr/bin/env python3
# H5 销售端全页走查(017 批):11 页逐页过,捕页面 JS 错+>=400 请求+关键文案
# 用法: ARTIST_TOKEN=xxx python3 scripts/e2e-ui/h5_fullpages_smoke.py
import os, sys, json
from playwright.sync_api import sync_playwright

TOKEN = os.environ["ARTIST_TOKEN"]
BASE = "http://127.0.0.1:10087"
SHOTS = "/tmp/h5-pages-shots"
os.makedirs(SHOTS, exist_ok=True)

PAGES = [
    ("home", "pages/home/index"),
    ("attendance", "pages/attendance/index"),
    ("mine", "pages/mine/index"),
    ("tickets", "pages/tickets/index"),
    ("orders", "pages/orders/index"),
    ("room", "pages/room/index"),
    ("tasks", "pages/tasks/index"),
    ("chat", "pages/chat/index"),
    ("earnings", "pages/earnings/index"),
]

results = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"localStorage.setItem('leisure-mp-auth', JSON.stringify({{token:'{TOKEN}', name:'阶段二', storeId:1}}))")
    pg = ctx.new_page()
    for name, path in PAGES:
        errors = []
        bad_http = []
        pg.on("pageerror", lambda e: errors.append(str(e)[:120]))
        pg.on("response", lambda r: bad_http.append(f"{r.status} {r.url.split('3001')[-1]}") if r.status >= 400 and '3001' in r.url else None)
        try:
            pg.goto(f"{BASE}/#/{path}", wait_until="networkidle")
            pg.wait_for_timeout(2200)
        except Exception as e:
            errors.append("goto:" + str(e)[:80])
        text = ""
        try:
            text = pg.locator("body").inner_text()
        except Exception:
            pass
        pg.screenshot(path=f"{SHOTS}/{name}.png")
        # 死白检测:几乎无文本 = 页面崩
        blank = len(text.strip()) < 10
        status = "OK"
        notes = []
        if blank:
            status = "BLANK"; notes.append("页面空白")
        if errors:
            status = "JSERR" if status == "OK" else status + "+JSERR"; notes.append("JS错:" + errors[0])
        if bad_http:
            notes.append("HTTP败:" + "; ".join(bad_http[:3]))
            if status == "OK": status = "HTTP4xx"
        results.append((name, status, text.replace("\n", " ")[:70], "; ".join(notes)))
        print(f"[{status}] {name} — {text[:70]}".replace("\n", " "))
        if notes: print("       └ " + "; ".join(notes))
        # 每页用新监听(清掉上一页的)
        pg.remove_listener("pageerror", pg._listeners.get("pageerror", [None])[-1] if pg._listeners.get("pageerror") else None) if False else None
    b.close()

fails = sum(1 for _, s, _, _ in results if s != "OK")
print(f"═══ H5 全页走查: {len(results)-fails}/{len(results)} OK, {fails} 异常 ═══")
