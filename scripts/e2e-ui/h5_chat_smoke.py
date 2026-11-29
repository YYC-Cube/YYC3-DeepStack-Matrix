#!/usr/bin/env python3
# H5 chat 走查冒烟(016 批):成员列表/引用发送/已读渲染 —— dev 10087 + dev API 3001
# 用法: ARTIST_TOKEN=xxx python3 scripts/e2e-ui/h5_chat_smoke.py   # 需 chromium(playwright)
import os, sys, json
from playwright.sync_api import sync_playwright

TOKEN = os.environ["ARTIST_TOKEN"]
BASE = "http://127.0.0.1:10087"
SHOTS = "/tmp/h5-chat-shots"
os.makedirs(SHOTS, exist_ok=True)

results = []
def chk(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("[PASS] " if ok else "[FAIL] ") + name + (" — " + detail if detail else ""))

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(base_url="http://127.0.0.1:3001", viewport={"width": 390, "height": 844})
    ctx.add_init_script(f"localStorage.setItem('leisure-mp-auth', JSON.stringify({{token:'{TOKEN}', name:'阶段二', storeId:1}}))")
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE + "/#/pages/chat/index", wait_until="networkidle")
    pg.wait_for_timeout(2500)
    pg.screenshot(path=f"{SHOTS}/1-groups.png")

    body_text = pg.locator("body").inner_text()
    chk("① 群列表加载", ("全店沟通群" in body_text), body_text[:80].replace("\n", " "))

    pg.locator("text=全店沟通群").first.click()
    pg.wait_for_timeout(1800)
    pg.screenshot(path=f"{SHOTS}/2-room.png")
    room_text = pg.locator("body").inner_text()
    has_member_btn = ("成员" in room_text)
    chk("② 聊天室·成员按钮", has_member_btn)
    if has_member_btn:
        pg.locator("text=成员").first.click()
        pg.wait_for_timeout(1500)
        pg.screenshot(path=f"{SHOTS}/3-members.png")
        mtext = pg.locator("body").inner_text()
        chk("③ 成员名单 Dialog(销售徽标/职级)", ("销售" in mtext) or ("管理" in mtext) or ("阶段二" in mtext))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(600)
        try:
            pg.locator("tar-view").first.click(position={"x": 10, "y": 10})
        except Exception:
            pass
        pg.wait_for_timeout(500)

    quote_btn_ok = True
    try:
        pg.locator("text=引用").first.click(timeout=5000)
        pg.wait_for_timeout(600)
    except Exception as e:
        quote_btn_ok = False
        chk("④ 引用按钮可见", False, str(e)[:60])
    if quote_btn_ok:
        chk("④ 引用按钮可见", True)
        # 发送走 REST 等价(既有坑:Taro H5 Input 无头环境 onInput 缺 detail,真机不受影响;
        # 页面会因打字崩挂——发送后重载页面验证渲染)
        msgs0 = ctx.request.get("http://127.0.0.1:3001/api/v1/chat/groups/1/messages?limit=3",
                                headers={"Authorization": "Bearer " + TOKEN}).json()
        rows0 = (msgs0.get("data") or {}).get("rows") or []
        target = rows0[-1] if rows0 else None
        sent = ctx.request.post("http://127.0.0.1:3001/api/v1/chat/groups/1/messages",
                                headers={"Content-Type": "application/json", "Authorization": "Bearer " + TOKEN},
                                data=json.dumps({"content": "引用走查-016批", "replyToId": target.get("id")}).encode()).json()
        chk("⑤ REST 发引用消息(含 replyToId)", sent.get("code") == 0, json.dumps(sent, ensure_ascii=False)[:80])
        pg.reload(wait_until="networkidle")
        pg.wait_for_timeout(1500)
        pg.locator("text=全店沟通群").first.click()
        pg.wait_for_timeout(2000)
        pg.screenshot(path=f"{SHOTS}/4-sent.png")
        sent_text = pg.locator("body").inner_text()
        chk("⑤b 气泡渲染引用条(↩ 回显)", ("引用走查-016批" in sent_text) and ("↩" in sent_text))

    msgs = ctx.request.get("http://127.0.0.1:3001/api/v1/chat/groups/1/messages?limit=5",
                           headers={"Authorization": "Bearer " + TOKEN}).json()
    rows = (msgs.get("data") or {}).get("rows") or []
    mine = [m for m in rows if (m.get("senderScope") == "ARTIST" and m.get("senderId") == 379)]
    if mine:
        last_id = mine[-1].get("id")
        lg = ctx.request.post("http://127.0.0.1:3001/api/v1/auth/admin/login",
                              headers={"Content-Type": "application/json"},
                              data=json.dumps({"account": "admin", "password": "Smoke@2026"}).encode()).json()
        atok = (lg.get("data") or {}).get("accessToken")
        rd = ctx.request.post("http://127.0.0.1:3001/api/v1/chat/groups/1/read",
                              headers={"Content-Type": "application/json", "Authorization": "Bearer " + atok},
                              data=json.dumps({"watermark": last_id}).encode()).json()
        chk("⑥ admin 读水位上报", rd.get("code") == 0, json.dumps(rd, ensure_ascii=False)[:80])
        pg.wait_for_timeout(12000)  # 等 10s 轻刷周期生效
        pg.screenshot(path=f"{SHOTS}/5-read.png")
        rtext = pg.locator("body").inner_text()
        chk("⑦ 已读 N 渲染", "已读" in rtext)
    else:
        chk("⑥ 找不到本人消息(跳过水位)", False)

    chk("⑧ 无页面 JS 错误", len(errors) == 0, "; ".join(errors[:2]))
    b.close()

fails = sum(1 for _, ok, _ in results if not ok)
print(f"═══ H5 chat 走查: PASS={len(results)-fails} FAIL={fails} ═══")
sys.exit(fails)
