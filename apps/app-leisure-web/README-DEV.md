# YYC³ LeisureManage Web 管理端 · 开发速查(README-DEV)

> 阶段3 交付:A1-A20 页面 + 门店参数 + 包厢房号管理;@yyc3/ui 组件库 + @yyc3/leisure-core 单源客户端。
> 阶段4 交付:PWA(manifest/安装流)+ 移动断点 BottomNav + A15 报备现场屏全屏二维码页。

## 快速启动

```bash
# 前置:leisure-api 已启动(3001);本目录 node_modules 为指向 app-web-full 的符号链接
# (规避 pnpm install 改动根锁文件;版本天然对齐,勿提交该链接)
cd apps/app-leisure-web
../app-web-full/node_modules/.bin/vite --port 3040
# 打开 http://localhost:3040(登录后进入)
```

| 校验 | 命令 |
|---|---|
| 类型检查 | `./node_modules/.bin/tsc --noEmit` |
| 生产构建 | `./node_modules/.bin/vite build`(产物 dist/) |
| 单元冒烟(P5) | `pnpm test`(vitest run;测试目录 `src/__tests__`) |

> ⚠️ 覆盖率说明(P5 接入,2026-12-17):`test:coverage` 已接 `@vitest/coverage-v8@5.0.4`,但冒烟期**刻意未设 thresholds**——app-desktop 教训:「无 thresholds 的 exit=0 不代表达标」;排期覆盖率战役时先测实况再注入 thresholds 棘轮(参照 P2-P4 各端口径)。

## 默认账号(开发)

同 leisure-api seed:管理员 `13103790379` / 财务(审批第二人)`13103790380`,初始密码见 services/leisure-api/README-DEV(首登必改)。

## 页面清单(05 文档 A 编号)

| 域 | 页面 | 路由 | 说明 |
|---|---|---|---|
| 档案 | A1 销售经理资料管理 | `#/artists` | 筛选含审核状态(§3);添加/编辑(A2 全字段表单,PUT 全量语义);审核流转;批量设置 |
| 档案 | A3 等级 / A4 组别 | `#/artists/levels` `#/artists/groups` | CRUD;有销售经理挂靠禁删 |
| 考勤 | A19 实时看板 | `#/attendance/realtime` | 统计卡+名单,10s 轮询 |
| 考勤 | A16 报备明细 / A17 汇总矩阵 / A18 补打卡 | `#/attendance/reports` `#/attendance/summary` `#/attendance/manual` |  |
| 场次 | A20 销售经理上下钟 | `#/sessions` | 代下钟(快照计费);串台标记;计费小时/单价/金额列(§8.3 维度) |
| 台费 | A5 台费规则 | `#/fees/rules` | 等级×房型矩阵+列表;40903 禁改提示 |
| 台费 | A7 充值 / A8 手动扣费 | `#/fees/recharge` `#/fees/deduct` | 幂等键防重;备注必填;≥阈值转审批(202+41201 引导文案) |
| 台费 | A9-A11 流水三查 | `#/fees/txns/RECHARGE|SESSION_DEDUCT|MANUAL_DEDUCT` | 汇总卡;冲正(反向流水) |
| 设置 | 门店参数(销售经理设置 8 项) | `#/settings/artist` | 计费阈值等即时生效;进行中场次按快照 |
| 设置 | 包厢房号管理 | `#/store/rooms` | 40907 唯一;房态流转;手工置占用被拒 |
| 现场屏 | A15 报备现场屏 | `#/attendance/screen` | 全屏二维码(scene 60s 轮换防截屏)+ 实时签到流 + requestFullscreen;WX 凭据就绪后自动显示真小程序码(阶段5) |
| II 期+ | A6/A12-A14 台票域、A21-A25 | `#/todo/:key` | 占位页,标注里程碑归属 |

## PWA(阶段4)

- `public/manifest.webmanifest` + SVG 图标(any/maskable);index.html 含 apple-mobile-web-app 元信息
- 安装流:`src/lib/pwa.ts` 自建 usePWAInstall(beforeinstallprompt 捕获/iOS 指引/standalone 检测);顶栏「安装」按钮按能力显隐
- **注意**:`@yyc3/admin` 的 usePWAManager 为 mock 实现(假 SW/缓存数据),勿用于真实安装流;离线 Service Worker 属 II 期 P0(离线计时兜底),本期未引入
- 移动断点(<768px):Sidebar 隐藏 → 底部五 Tab(档案/看板/上下钟/流水/设置,permCodes 过滤)
- **已知陷阱**:@yyc3/ui Card 基类自带 `flex-col`,横向布局须显式加 `flex-row`;zustand 选择器不得返回新引用(如 `.bind(...)` → 无限重渲染 Maximum update depth)

## 已知边界

- 登录态存 localStorage(zustand persist);JWT 2h,401 自动登出回登录页
- 后端 Decimal 过 API 为字符串:前端统一 `num()/fmtMoney()` 收敛,负余额红色
- 金额写操作均带 Idempotency-Key(leisure-core `newIdempotencyKey` 单源)
- UI 自动化:本机 IAB(webview)存在**输入事件分发失效**的环境限制(新标签复现;渲染/JS/网络全通)——交互层验证用真实浏览器人工核验或独立 Playwright;渲染层已截图验收(登录页/A1 桌面+移动/A15 现场屏)

## 独立运行（仓外闭环）

2026-12-17 七端仓外独立运行验证实测（独立区 `/Volumes/Max/dsm-indie/leisure-web/`，全新解析 lockfile）：

| install | 包构建 | build | tsc | test |
|---|---|---|---|---|
| 0 错误 | 0 错误 | 0 错误（2.17s） | 0 错误 | 4 文件/40 用例全绿 |

- **依赖闭包（3 包）**：`@yyc3-deepstack/ui` + `@yyc3/leisure-core` + `@yyc3/theme`（dependencies 全 `workspace:*`）——独立区须按 `apps/<端>/ + packages/<闭包>/` 同构布局全量拷入。
- **独立区最小搭建四要点**：
  1. 布局：根 package.json（`packageManager: pnpm@12.11.2`,`engines.node>=22`）+ pnpm-workspace.yaml（`packages: apps/*+packages/*`）+ `apps/<端>/` + `packages/<闭包>/` + `tools/stubs/{download-git-repo,extract-zip}`（overrides 的 file: 引用必须实体存在）。
  2. 仓根 pnpm-workspace.yaml 的 pnpm 策略段必须随迁（pnpm 12 不读 package.json 的 pnpm 字段）：allowBuilds（缺=ERR_PNPM_IGNORED_BUILDS/esbuild postinstall 静默跳过）、overrides 50+ 条安全钉版、packageExtensions ~30 条 peer 补丁、blockExoticSubdeps、auditConfig。
  3. G0 顺序：先 `pnpm -r --filter './packages/*' build`（exports 指向 dist 的包）再端 build/test（theme/src 形制包除外）。
  4. 独立区 lockfile 全新解析生成（不拷仓根 lockfile）。
- **端特有说明（软阻塞登记）**：`src/styles/tailwind.css` 含 `@source '../../../../packages/ui/src/**'`——Tailwind 内容扫描依赖 `apps/ + packages/` 同构布局；单端不带 packages 拷出时该相对路径落空、构建不报错但**静默丢 Tailwind 扫描**（组件类名样式缺失）。仓外拷贝须连同闭包目录同构摆放。
