#!/usr/bin/env python3
# H5 交互深走(017 批):签到/签退周期+订单行+台票导出 —— 仅点可见元素(避开隐藏导航栏)
# 用法: ARTIST_TOKEN=xxx python3 scripts/e2e-ui/h5_interact_smoke.py
import os, sys
from playwright.sync_api import sync_playwright

TOKEN = os.environ["ARTIST_TOKEN"]
BASE = "http://127.0.0.1:10087"

def click_visible(pg, text, tag=None, last=False, timeout=8000):
    """点可见的 text 元素;tag=TARO-BUTTON-CORE 等可精准避开隐藏导航/tabbar 标签"""
    loc = pg.get_by_text(text, exact=True)
    n = loc.count()
    if n == 0:
        raise RuntimeError(f"无「{text}」元素")
    idxs = range(n - 1, -1, -1) if last else range(n)
    for i in idxs:
        el = loc.nth(i)
        try:
            if not el.is_visible():
                continue
            if tag is not None and el.evaluate("e=>e.tagName") != tag:
                continue
            el.click(timeout=3000)
            return True
        except Exception:
            continue
    if tag is None:
        raise RuntimeError(f"「{text}」无可点击目标({n} 个)")
    # 兜底:指定标签无果→任意可见者
    for i in range(n):
        el = loc.nth(i)
        try:
            if el.is_visible():
                el.click(timeout=3000)
                return True
        except Exception:
            continue
    raise RuntimeError(f"「{text}」无可点击目标({n} 个)")

ok = []; fail = []
def chk(n, c, d=""):
    (ok if c else fail).append(n)
    print(("[PASS] " if c else "[FAIL] ") + n + ((" — " + d) if d else ""))

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"localStorage.setItem('leisure-mp-auth', JSON.stringify({{token:'{TOKEN}', name:'阶段二', storeId:1}}))")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:80]))

    # ① 报备签到:类型选「签到」→ 点提交「签到」→ 期望态翻转
    pg.goto(BASE + "/#/pages/attendance/index", wait_until="networkidle")
    pg.wait_for_timeout(2200)
    try:
        click_visible(pg, "签到", tag="TARO-TEXT-CORE")   # 类型 chip
        pg.wait_for_timeout(400)
        before = pg.locator("body").inner_text()
        click_visible(pg, "签到", tag="TARO-BUTTON-CORE") # 提交按钮
        pg.wait_for_timeout(2000)
        after = pg.locator("body").inner_text()
        chk("① 报备签到交互", ("已签到" in after or "报备时间" in after) and after != before, after[:50].replace("\n", " "))
    except Exception as e:
        chk("① 报备签到交互", False, str(e)[:70])

    # ② 签退(在岗态的签退是可点 Text,非 tar-button)
    try:
        click_visible(pg, "签退", tag="TARO-TEXT-CORE")
        pg.wait_for_timeout(2000)
        t2 = pg.locator("body").inner_text()
        chk("② 签退交互", ("已签退" in t2 or "签退时间" in t2))
    except Exception as e:
        chk("② 签退交互", False, str(e)[:70])

    # ③ 订单行点击(子串定位行标题)
    pg.goto(BASE + "/#/pages/orders/index", wait_until="networkidle")
    pg.wait_for_timeout(2200)
    try:
        pg.locator("text=点单 · 1 项").first.click(timeout=6000)
        pg.wait_for_timeout(1200)
        t3 = pg.locator("body").inner_text()
        chk("③ 订单行点击响应", len(t3) > 60)
    except Exception as e2:
        chk("③ 订单行点击响应", False, str(e2)[:70])

    # ④ 台票流水导出下载
    pg.goto(BASE + "/#/pages/tickets/index", wait_until="networkidle")
    pg.wait_for_timeout(2200)
    try:
        with pg.expect_download(timeout=8000) as dl:
            click_visible(pg, "导出 xlsx")
        d = dl.value
        chk("④ 台票导出下载", d.suggested_filename.endswith((".xls", ".xlsx")), d.suggested_filename)
    except Exception as e:
        chk("④ 台票导出下载", False, str(e)[:70])

    chk("⑤ 全程无 JS 错", len(errs) == 0, "; ".join(errs[:2]))
    b.close()

print(f"═══ H5 交互深走: PASS={len(ok)} FAIL={len(fail)} ═══")
sys.exit(len(fail))
