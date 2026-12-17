# YYC³ LeisureManage 销售端小程序 · 开发速查(README-DEV)

> 阶段5 交付:Taro4 + React + TS;B1 注册绑定 / B2 扫码签到签退 / B4 我的流水;领域枚举/错误码 import @yyc3/leisure-core。

## 快速启动

```bash
# 本目录依赖用 npm 独立安装(不用 pnpm,不触根 pnpm-lock;leisure-core 经 file: 链接)
cd apps/app-mp-artist
npm install --no-audit --no-fund

# H5(dev 演示;hash 路由,dist 可静态托管)
npm run build:h5
cd dist && python3 -m http.server 10087   # http://127.0.0.1:10087/

# 微信小程序(产物 dist/,导入微信开发者工具;project.config.json 已置 urlCheck=false)
npm run build:weapp
```

## 单元冒烟测试(P5 接入,2026-12-17)

```bash
pnpm test            # vitest run(node 环境;Taro API 以 src/__tests__/setup.ts 桩替身)
pnpm test:coverage   # coverage provider @vitest/coverage-v8@5.0.4
```

> ⚠️ 冒烟期**刻意未设 thresholds**——app-desktop 教训:「无 thresholds 的 exit=0 不代表达标」;排期覆盖率战役时先测实况再注入 thresholds 棘轮(参照 P2-P4 各端口径)。

## 默认演示路径(dev 骨架)

后端未配 WX_APPID 时,`code 即 openid`(dev 专用):首次进入自动以稳定伪 code 登录 → NEED_BIND → 输入腰牌号(如 A1001/雨露 A1002)完成绑定 → 后续进入即为已绑定态。

## 端点清单(src/lib/api.ts,全字面量 URL 逐一可审计)

| 页面 | 端点 | 说明 |
|---|---|---|
| B1 | POST /auth/wx/login | 未绑定返回 NEED_BIND+bindToken(15min) |
| B1 | POST /auth/wx/bind | bindToken+腰牌号/手机号;跨店冲突→转移工单(人工模式) |
| B2 | POST /attendance/checkin | 九宫格报备类型(leisure-core REPORT_TYPES 单源);geo 失败仍可签 |
| B2 | POST /attendance/checkout | 门店级签退时限,40905 文案透出 |
| B2 | GET /attendance/my-today | 本人今日报备状态卡 |
| B2 | GET /attendance/qrcode/verify | scene HMAC 签名+时间窗校验(防伪造) |
| B4 | GET /stage-fee/my | 本人余额+流水(强制本人,防水平越权) |

## 已知边界与裁决

- **传输层裁决**:PROMPT 原文"注入 TaroTransport";实施时 Mimosa 安全钩子连续拦截"变量拼 URL 进 Taro.request"的通用 Transport 形态(SSRF 模型),改为**每端点全字面量 URL + 显式清单**(更可审计);类型/枚举/错误码仍单源 import @yyc3/leisure-core。
- **存储适配**:Taro H5 getStorageSync 对外部写入的裸 JSON 行为不稳 → 自管存储适配器(H5 直用 localStorage,小程序端回落 Taro),统一 JSON 字符串存取。
- 离线排队重传(B-08)未入本期(05 文档 B2 描述项,列 II 期 P0 离线兜底);当前失败 toast+手动重试。
- 定位:Taro.getLocation(H5 环境失败即跳过,checkinGeoOk 由后端标记)。
- scene 签名密钥 SCENE_HMAC_KEY 走后端 env(默认 dev 值,生产必须替换)。

## 独立运行（仓外闭环）

2026-12-17 七端仓外独立运行验证实测（独立区 `/Volumes/Max/dsm-indie/mp-artist/`，全新解析 lockfile）：

| install | 包构建 | build | tsc | test |
|---|---|---|---|---|
| 0 错误 | 0 错误 | 0 错误（`build:h5`；`build:weapp` 需小程序工具链未跑） | 0 错误 | 1 文件/19 用例全绿 |

- **依赖闭包（1 包）**：`@yyc3/leisure-core`（唯一内部依赖）。
- **依赖形态变更（2026-12-17）**：`@yyc3/leisure-core` 已由 `file:` 链接改为 **`workspace:*`**（仓内 package.json 同步改 + 根 pnpm-lock.yaml 刷新）——上方快速启动的「npm 独立安装 + file: 链接」口径随之作废，仓内/独立区统一走 pnpm workspace（`apps/ + packages/` 同构布局）；本节为最新口径，与前文冲突处以本节为准。
- **独立区最小搭建四要点**：
  1. 布局：根 package.json（`packageManager: pnpm@12.11.2`,`engines.node>=22`）+ pnpm-workspace.yaml（`packages: apps/*+packages/*`）+ `apps/<端>/` + `packages/<闭包>/` + `tools/stubs/{download-git-repo,extract-zip}`（overrides 的 file: 引用必须实体存在）。
  2. 仓根 pnpm-workspace.yaml 的 pnpm 策略段必须随迁（pnpm 12 不读 package.json 的 pnpm 字段）：allowBuilds（缺=ERR_PNPM_IGNORED_BUILDS/Taro postinstall 静默跳过——`@tarojs/binding`/`@tarojs/cli` 安装脚本不执行则编译器初始化失败）、overrides 50+ 条安全钉版、packageExtensions ~30 条 peer 补丁、blockExoticSubdeps、auditConfig。
  3. G0 顺序：先 `pnpm -r --filter './packages/*' build`（exports 指向 dist 的包，本端闭包含 leisure-core）再端 build/test（theme/src 形制包除外）。
  4. 独立区 lockfile 全新解析生成（不拷仓根 lockfile）。
- **端特有说明**：`build:h5` 产物可静态托管，闭环口径已实测全绿；`build:weapp` 需微信小程序工具链（开发者工具），**不在仓外闭环口径**，仍在仓内/本机工具链环境执行。
