<div align="center">

<img src="public/yyc3-family.png" width="1800" alt="YYC³ AI Family 家族顶图" title="YYC³ AI Family（原图 1800×450）" />

# YYC³ CloudPivot Intelli-Matrix
<!-- yyc3:standard-badges -->
<p align="center">
  <a href="https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/actions/workflows/deploy-pages.yml"><img src="https://img.shields.io/github/actions/workflow/status/YYC-Cube/YYC3-DeepStack-Matrix/deploy-pages.yml?branch=main&style=flat-square&label=Pages" alt="Pages"></a>
  <a href="https://deepstack-matrix.yyc3.top"><img src="https://img.shields.io/badge/site-deepstack-matrix.yyc3.top-00d4ff?style=flat-square&logo=githubpages&logoColor=white" alt="Live Site"></a>
  <a href="https://github.com/YYC-Cube/YYC3-DeepStack-Matrix"><img src="https://img.shields.io/github/last-commit/YYC-Cube/YYC3-DeepStack-Matrix?style=flat-square" alt="Last Commit"></a>
  <a href="https://github.com/YYC-Cube/YYC3-DeepStack-Matrix"><img src="https://img.shields.io/github/languages/top/YYC-Cube/YYC3-DeepStack-Matrix?style=flat-square" alt="Top Language"></a>
  <a href="https://github.com/YYC-Cube/YYC3-DeepStack-Matrix"><img src="https://img.shields.io/github/repo-size/YYC-Cube/YYC3-DeepStack-Matrix?style=flat-square" alt="Repo Size"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/version-v1.0.0-blue?style=flat-square" alt="Version"></a>
</p>


> **命名说明**(移交清单 #7 处置,2026-11-07):本仓 slug 为 **DeepStack-Matrix**——即 CloudPivot Matrix 家族的 monorepo 底座实现(后端服务/领域单源包/共享组件库);品牌叙事沿用家族名 CloudPivot Intelli-Matrix,两者并存不冲突。

**言启象限 · 语枢未来 | 七端 · 十三包 · 服务一栈 · 全链路质量门禁(G0-G8) · 依赖安全零告警**

`一码四形态` `Monorepo` `React 19` `TypeScript strict` `Vite 8` `pnpm workspace` `shadcn/ui + Radix`

<!-- ═══════════════ 徽章体系 · 组① 品牌与仓库（静态真链 · 不伪造状态） ═══════════════ -->
[![License](https://img.shields.io/badge/license-MIT-grey)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/pulls)
[![DeepStack 血统](https://img.shields.io/badge/%40yyc3--deepstack-%E5%9B%9B%E4%BB%B6%E5%A5%97%200.2.x-06b6d4?logo=npm)](https://www.npmjs.com/org/yyc3-deepstack)
[![Version](https://img.shields.io/badge/monorepo-v1.0.0-f59e0b)](package.json)

<!-- ═══════════════ 组② CI 与发布（本仓公开仓 · CI push→main 直出实时状态） ═══════════════ -->
[![CI 质量门禁](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/actions/workflows/ci.yml/badge.svg)](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/actions/workflows/ci.yml)
[![发布](https://img.shields.io/badge/%E5%8F%91%E5%B8%83-tag%20v%2A%20%E2%86%92%20release.yml-9ca3af)](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/actions/workflows/release.yml)

<!-- ═══════════════ 组③ 质量门禁基线（本地 gates 实证快照） ═══════════════ -->
[![G1-G7](https://img.shields.io/badge/%E9%97%A8%E7%A6%81-verify--gates%20G0--G8%20%E5%85%A8%E7%BB%BF-brightgreen)](scripts/verify-gates.sh)
[![tsc](https://img.shields.io/badge/tsc-13%20pkgs%20%C2%B7%207%20apps%20%C2%B7%200%20errors-blue)](scripts/verify-gates.sh)
[![覆盖率](https://img.shields.io/badge/%E5%8C%85%E8%A6%86%E7%9B%96%E7%8E%87-7%20%E5%8C%85%C3%9785%25%EF%BC%88%E5%9B%9B%E9%A1%B9%EF%BC%89-brightgreen)](docs/YYC3-质量-测试覆盖率实况-20261204.md)
[![i18n 裸键](https://img.shields.io/badge/i18n%E8%A3%B8%E9%94%AE-0%20%C2%B7%201220%20keys-success)](scripts/i18n-bare-key-scan.mjs)
[![复用率](https://img.shields.io/badge/%E4%B8%89%E7%AB%AF%E5%87%80%E6%89%BF%E6%8E%A5%E7%8E%87-83.5%25%20%C2%B7%20DoD%E2%89%A580%25-success)](scripts/reuse-report.mjs)
[![audit](https://img.shields.io/badge/pnpm%20audit-0%20vulnerabilities-success)](docs/YYC3-质量-依赖安全闭环-20261204.md)
[![视觉基线](https://img.shields.io/badge/%E8%A7%86%E8%A7%89%E5%9F%BA%E7%BA%BF-61%E5%BC%A0%20%C2%B7%20diff%E2%89%A40.5%25-purple)](docs/YYC3-组件拆分-指导文档/)
[![测试](https://img.shields.io/badge/%E6%B5%8B%E8%AF%95-13%E5%8C%85%2B%E4%BA%94%E7%AB%AF%20%C2%B7%20CI%20%E5%9B%9B%20job-blue)](.github/workflows/ci.yml)

<!-- ═══════════════ 组④ 技术栈（package.json 实测锚定） ═══════════════ -->
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-42-47848F?logo=electron&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-Radix-black?logo=shadcnui&logoColor=white)
![Node](https://img.shields.io/badge/Node-%E2%89%A522-339933?logo=nodedotjs&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspace%2012-F69220?logo=pnpm&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-%E5%88%86%E7%89%87-6E9F18?logo=vitest&logoColor=white)

<!-- ═══════════════ 组⑤ 文档与治理 ═══════════════ -->
[![Docs](https://img.shields.io/badge/docs-%E6%96%87%E6%A1%A3%E6%80%BB%E5%AF%BC%E8%88%AA-8b5cf6)](docs/README.md)
[![CodeQL](https://img.shields.io/badge/SAST-CodeQL-0969DA?logo=github&logoColor=white)](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/security/code-scanning)
[![Lighthouse](https://img.shields.io/badge/Lighthouse-perf%E2%89%A50.9%20%C2%B7%20%E5%AE%9E%E6%B5%8B0.94-F5A623?logo=lighthouse&logoColor=white)](.github/workflows/ci.yml)
[![贡献指南](https://img.shields.io/badge/%E8%B4%A1%E7%8C%AE%E6%8C%87%E5%8D%97-CONTRIBUTING-blue)](CONTRIBUTING.md)
[![Contributor Covenant](https://img.shields.io/badge/Contributor_Covenant-v2.1-4c1.svg)](CODE_OF_CONDUCT.md)
[![安全政策](https://img.shields.io/badge/%E5%AE%89%E5%85%A8%E6%94%BF%E7%AD%96-SECURITY.md-2ea44f)](SECURITY.md)

</div>

---

> **_YYC³_**（YanYuCloudCube™ · 注册商标）｜ 言启象限 | 语枢未来
> ***Words Initiate Quadrants, Language Serves as Core for the Future***
> 万象归元于云枢 ｜ 深栈智启新纪元
> ***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

**YYC³ CloudPivot Intelli-Matrix** 是「YYC³ Family 本地闭环多端推理矩阵数据看盘系统」——由四个同源历史项目（P1 结构范式 / P2 沙箱韧性 / P3 工程门禁 / P4 功能纵深）经统一拆分收敛而成的 **pnpm Monorepo**：

> 🧩 **七端**（4 同源 Web/桌面 + 沙箱 + 小程序 + 独立浮窗应用） · 📦 **十三包**（`@yyc3/*` 九包 + `@yyc3-deepstack/*` 四包） · ⚙️ **服务一栈**（`services/leisure-api`：Nest 11 + Prisma/Postgres + Redis）

覆盖 AI Family 智能体矩阵、监控中心、运维管理、智慧酒店、通讯基站、IDE 开发工具、AI 音乐创作等业务域。工作区目录名 **YYC3-DeepStack-Matrix（深栈矩阵）**——出处「深栈智启新纪元」：十三包深栈能力层托举七端。

> 🧬 **双 scope 血统注记**（Package-Ops 包治理定案）：`@yyc3-deepstack/*` 四件套（core/store/ui/ide）= **DeepStack 血统**独立 npm 发布线 **0.2.x**（core/store/ui `0.2.0` · ide `0.2.1`，2026-11-28 线，[npm org 实证](https://www.npmjs.com/org/yyc3-deepstack)）；`@yyc3/*` 九包 = **Family 血统** `0.1.x` workspace 内消费线。版本锚定与发布治理唯一台账见 [YYC3-Package-Ops](https://github.com/YYC-Cube/YYC3-Package-Ops)。

---

## 目录

1. [快速开始](#一快速开始)
2. [仓库拓扑：七端 · 十三包 · 服务一栈](#二仓库拓扑七端--十三包--服务一栈)
3. [架构总览（图标可视化 + 依赖拓扑）](#三架构总览图标可视化--依赖拓扑)
4. [视觉资产分层](#四视觉资产分层l1-l4)
5. [质量门禁与安全体系](#五质量门禁与安全体系)
6. [开发者工作流（含 FAQ）](#六开发者工作流含-faq)
7. [文档体系索引](#七文档体系索引)
8. [社区与贡献](#八社区与贡献)
9. [变更历史](#九变更历史)

---

## 一、快速开始

```bash
# 环境要求：Node ≥ 22 / pnpm ≥ 10（packageManager 锁 12.11.2）/ Python 3（可选：视觉比对脚本）
pnpm install                 # 安装（workspace 全量）

# 七端开发（端口纪律：3030 起，占用即上移）
pnpm --filter @yyc3/app-web-full dev         # P1 完整版        → http://localhost:3030（首页时钟环）
pnpm --filter @yyc3/app-sandbox-lite dev     # P2 沙箱版        → http://localhost:3031
pnpm --filter @yyc3/app-desktop dev          # P3 桌面版        → http://localhost:3032（Electron: electron:dev）
pnpm --filter @yyc3/app-web-classic dev      # P4 经典版        → http://localhost:3033
pnpm --filter @yyc3/app-leisure-web dev      # 休闲管理 Web 端  → http://localhost:3040（消费 leisure-api）
pnpm --filter @yyc3/app-ai-assistant dev     # AI 浮窗独立应用  → http://localhost:3120（双形态：独立/可插拔）
pnpm --filter @yyc3/app-mp-artist build:weapp # 小程序端（Taro4 构建产物）

# 一键质量门禁（提交前必过）
pnpm gates                  # 全量六阶段（含四端 build）
pnpm gates:quick            # 快速四阶段（跳 build）

# 安全审计（提交前必过；当前 0 告警）
pnpm audit

# 测试
pnpm --filter @yyc3/app-web-full test -- --run

# 包测试（13 包；7 包带 85%×4 覆盖阈值，见 docs/YYC3-质量-测试覆盖率实况-20261204.md）
pnpm -r --filter './packages/*' test
pnpm -r --filter './packages/*' test:coverage

# 端覆盖率（四端 coverage provider 已与 vitest 5.0.4 对齐）
pnpm --filter @yyc3/app-ai-assistant test:coverage
```

> **覆盖率实况（2026-12-04）**：**7 个包四项 ≥85**（core/store/ui/ide/leisure-core/theme/business，
> CI coverage job 强门禁）；端侧 ai-assistant **81.38%**（31 文件/259 用例）、web-full 64.4%、classic 52.1%、
> desktop 52.0%、sandbox-lite 38.2%——端侧达标路线（P1-P5 分批）见
> [docs/YYC3-质量-测试覆盖率实况-20261204.md](docs/YYC3-质量-测试覆盖率实况-20261204.md)。
> **依赖安全**：`pnpm audit` **0 告警**（176→0 全程见 [docs/YYC3-质量-依赖安全闭环-20261204.md](docs/YYC3-质量-依赖安全闭环-20261204.md)）。

> **认证进入**：未登录访问任意路由会重定向 Login；点击 **GHOST MODE** 可全权进入（开发/演示态）。

---

## 二、仓库拓扑：七端 · 十三包 · 服务一栈

```text
YYC3-DeepStack-Matrix/
├── 🖥️ apps/                          # 七端应用
│   ├── app-web-full/                # P1 完整版 —— 结构最规范（modules 域组织 + 首页时钟环）  :3030
│   ├── app-sandbox-lite/            # P2 沙箱版 —— Figma Make 特化（React 18 独立演进）        :3031
│   ├── app-desktop/                 # P3 桌面版 —— Electron 42（打包/CI 遗产源）              :3032
│   ├── app-web-classic/             # P4 经典版 —— 功能纵深（8 角色 Agent 全集）              :3033
│   ├── app-leisure-web/             # 休闲管理 Web 端 —— 消费 leisure-api + leisure-core      :3040
│   ├── app-ai-assistant/            # AI 浮窗独立应用 —— 双形态（独立 / 宿主可插拔），自包含红线 :3120
│   └── app-mp-artist/               # 小程序端 —— Taro 4（weapp 构建产物）
│
├── 📦 packages/                      # 十三包（源码直编：exports → src/*.ts）
│   ├─ 基础层
│   │   ├── theme/       → 主题令牌单源（8 域主题；覆盖率 96）
│   │   ├── ui/          → shadcn/Radix 同源组件（GlassCard/YYC3Logo 品牌）〔DeepStack 血统〕
│   │   ├── core/        → 引擎层（types 单源 + db-adapter/database + i18n + hooks + CRDT）〔DeepStack 血统〕
│   │   └── store/       → zustand 状态域（slices + offline）〔DeepStack 血统〕
│   ├─ 业务域层
│   │   ├── ai-family/   → AI Family 特深域（87 件：组件+slices+HotelDashboard）
│   │   ├── monitor/     → 监控中心（21 组件 + AISuggestion）
│   │   ├── ops/         → 运维管理（20 组件 + full-backup）
│   │   ├─ admin/        → 系统管理（16 组件）
│   │   ├── business/    → 业务引擎（hotel-engines + comm-station；含知识库/语音/学习引擎）
│   │   ├── ai/          → AI 域组件（模型面板/诊断）
│   │   └── ide/         → IDE 开发工具（CodeEditor/theme-presets/ArchitectureAudit）〔DeepStack 血统〕
│   ├─ 壳层
│   │   └─ shell/        → Layout/Sidebar/CommandPalette + NavRegistry 单源
│   └─ 领域单源
│       └── leisure-core/ → 营业日/台费/台票/定价/API Client（Web+PWA+Taro+后端共用）
│
├── ⚙️ services/
│   └── leisure-api/                 # Nest 11 + Prisma/Postgres + Redis（业务后端，prod :3002）
│
├── 🛡️ tools/stubs/                  # 安全 stub（无补丁漏洞链物理移出）：download-git-repo / extract-zip
│
├── 🧰 scripts/                      # 质量门禁工具链
│   ├── verify-gates.sh              # G0-G8 一键门禁（G0 包构建 → G7 目录全覆盖 → G8 文档与纪律扫描）
│   ├── mock-audit.mjs               # 失效 vi.mock 扫描（STALE=0）
│   ├── i18n-bare-key-scan.mjs       # i18n 裸键扫描（字符级 lexer 解析语言包）
│   ├── reuse-report.mjs             # 复用率双口径报表（import / 域组件承接率）
│   └── smoke-all-domains.sh         # 全域冒烟（38 域，部署后验证）
│
├── 🔁 .github/workflows/
│   ├── ci.yml                       # push/PR：gates + coverage(85×4) + SAST(CodeQL) + Lighthouse(≥0.9)
│   ├── dependabot-auto-merge.yml    # patch/minor 自动 rebase 合并（仓库仅允许 rebase）
│   └── release.yml                  # tag v*：Electron 三平台 matrix + Docker GHCR
│
├── 🖼️ public/                       # 静态资产 + 视觉基线截图归档
└── 📚 docs/                         # 指导文档体系（实况导航见 docs/README.md）
```

> 〔DeepStack 血统〕标注 = `@yyc3-deepstack/*` scope 四件套（npm 独立发布线 0.2.x）；其余九包为 `@yyc3/*` Family 血统 0.1.x。见 §三 血统注记。

---

## 三、架构总览（图标可视化 + 依赖拓扑）

> 图例：🎨 品牌/主题 ｜ 🧱 基础件 ｜ 🔌 引擎 ｜ 🗃️ 状态 ｜ 🧩 业务域 ｜ 🛰️ 服务 ｜ 🖥️ 端 ｜ ✅ 门禁 ｜ 🛡️ 安全

```text
╔══════════════════════════════════════════════════════════════════════════════════════╗
║  ✅ 质量与安全环绕层（本地 pnpm gates ↔ CI 四 job 双轨）                              ║
║  ┌──────────────────────────────────────┬───────────────────────────────────────┐   ║
║  │ 🧪 G0 包产物构建（tsup → dist）        │ 🔐 coverage job（7 包 85%×4 强门禁）    │   ║
║  │ 🔎 G1 十三包 tsc · G2 七端 tsc          │ 🛡️ SAST CodeQL（每笔）                  │   ║
║  │ 🏗️ G3 七端 build（含 Taro weapp）       │ 🚦 Lighthouse perf ≥0.9（实测 0.94）    │   ║
║  │ 🧹 G4 vi.mock · G5 i18n · G6 复用率     │ 📦 pnpm audit 0 告警（安全 override 制）│   ║
║  │ 🧭 G7 目录全覆盖断言（新增端/包必入册）  │ 🤖 dependabot auto-merge（rebase）      │   ║
║  └──────────────────────────────────────┴───────────────────────────────────────┘   ║
╠══════════════════════════════════════════════════════════════════════════════════════╣
║  🖥️ 端层（7 端 · hash 路由 + 认证门禁 + 测试矩阵五端）                                ║
║  ┌────────────┬────────────┬────────────┬────────────┐   ┌──────────────────────┐   ║
║  │🖥️ web-full │🧪 sandbox  │💻 desktop  │📱 web-     │   │🌐 leisure-web :3040 │   ║
║  │:3030 P1    │:3031 P2    │:3032 P3    │classic :3033│  │🤖 ai-assistant :3120│   ║
║  │时钟环首页   │React18 独立│Electron 42 │8 角色 Agent│  │📦 mp-artist (weapp)  │   ║
║  └─────┬──────┴─────┬──────┴─────┬──────┴─────┬──────┘   └──────────┬───────────┘   ║
║        └────────────┴──── workspace:* ────────┴─────────────────────┘              ║
╠══════════════════════════════════════════════════════════════════════════════════════╣
║  🧩 业务域包层（八大导航全覆盖）                                                     ║
║  ┌───────────────┬───────────────┬───────────────┬───────────────────────────┐      ║
║  │🪄 ai-family   │📊 monitor     │🛠️ ops         │🗂️ admin                   │      ║
║  │87 件特深域    │21 组件        │20 组件+备份   │16 组件                    │      ║
║  ├───────────────┼───────────────┼───────────────┼───────────────────────────┤      ║
║  │🏨 business    │🤖 ai          │🧑‍💻 ide        │📡 leisure-core（领域单源）│      ║
║  │hotel 引擎束   │模型面板/诊断  │CodeEditor     │营业日/台费/台票/定价/Client│     ║
║  └───────┬───────┴───────┬───────┴───────┬───────┴─────────────┬─────────────┘      ║
║          └─── 依赖单向（apps → shell → 业务域 → store → core → ui/theme）───┘        ║
╠══════════════════════════════════════════════════════════════════════════════════════╣
║  🚪 壳层 @yyc3/shell   Layout · Sidebar · BottomNav · CommandPalette(⌘K) · Login     ║
╠══════════════════════════════════════════════════════════════════════════════════════╣
║  🗃️ 状态层 @yyc3-deepstack/store   zustand slices + offline + useOfflineMode         ║
╠══════════════════════════════════════════════════════════════════════════════════════╣
║  🔌 引擎层 @yyc3-deepstack/core     types 单源 · i18n 三语契约 · db-adapter · CRDT    ║
╠══════════════════════════════════════════════════════════════════════════════════════╣
║  🧱 基础层 🎨 @yyc3/theme（8 域令牌） · @yyc3-deepstack/ui（shadcn/Radix 同源件）     ║
╠══════════════════════════════════════════════════════════════════════════════════════╣
║  🛰️ 服务层 services/leisure-api（Nest 11 · Prisma/Postgres · Redis · JWT/RBAC/幂等） ║
║      ✓ 迁移→优雅重启编排（deploy-prod.sh） ✓ 全域冒烟 38/38                            ║
╚══════════════════════════════════════════════════════════════════════════════════════╝

     🎯 交付形态：独立应用 / 宿主可插拔(widget) / Electron 桌面 / Taro 小程序 / 服务端 API
     🛡️ 供应链：pnpm overrides 补丁线 + 无补丁链 stub 物理移除 + dependabot 自动合并
```

> 依赖方向自上而下严格单向（无环）；类型唯一真源在 `@yyc3-deepstack/core/types`，端侧分件为纯 re-export 桥。
> 服务端（services/leisure-api）依赖 `@yyc3/leisure-core` 领域单源，与七端共享同一契约。

### 包依赖拓扑（Mermaid · 十三包 package.json 实测）

依赖边取自各 `packages/*/package.json` 的 `dependencies`（`workspace:*`），非叙述推断：

```mermaid
flowchart TB
    APPS["🖥️ 七端 apps/*<br/>（workspace:* 消费）"]

    subgraph BIZ["🧩 @yyc3 壳层与业务域（Family 血统 · 0.1.x）"]
        SHELL["@yyc3/shell<br/>Layout · CommandPalette"]
        ADMIN["@yyc3/admin"]
        OPS["@yyc3/ops"]
        MONITOR["@yyc3/monitor"]
        AIFAMILY["@yyc3/ai-family"]
        AICOMP["@yyc3/ai"]
        BUSINESS["@yyc3/business"]
    end

    subgraph DS["📦 @yyc3-deepstack 四件套（DeepStack 血统 · npm 0.2.x 已发布）"]
        IDE["@yyc3-deepstack/ide · 0.2.1<br/>CodeEditor · xterm"]
        STORE["@yyc3-deepstack/store · 0.2.0<br/>zustand slices + offline"]
        CORE["@yyc3-deepstack/core · 0.2.0<br/>types 单源 · i18n · db-adapter"]
        UI["@yyc3-deepstack/ui · 0.2.0<br/>shadcn/Radix 同源件"]
    end

    subgraph BASE["🎨 零依赖基础单源"]
        THEME["@yyc3/theme<br/>8 域主题令牌"]
        LC["@yyc3/leisure-core<br/>营业日 · 台费 · 台票 · 定价"]
    end

    SRV["⚙️ services/leisure-api<br/>Nest 11 · Prisma/Postgres"]
    LWEB["🌐 app-leisure-web"]

    APPS -->|workspace consumption| BIZ
    APPS -->|workspace consumption| DS
    APPS -->|theme tokens| THEME
    SHELL --> ADMIN
    SHELL --> IDE
    ADMIN --> OPS
    MONITOR --> AIFAMILY
    MONITOR --> OPS
    AIFAMILY --> BUSINESS
    OPS --> IDE
    BIZ -->|"域包与壳层均依赖 core/store/ui（business 仅 core+ui）"| DS
    IDE --> CORE
    IDE --> STORE
    IDE --> UI
    STORE --> CORE
    LWEB --> LC
    SRV --> LC
```

> 实测要点：① `@yyc3-deepstack/ui` **不依赖** core/store（独立组件库，peer 仅 react/react-dom）；
> ② `store → core` 单向，`ide → core/store/ui` 三依赖（聚合最上层包）；
> ③ 业务域内部分层 `business → ai-family → monitor → ops/admin`，`shell` 仅桥接 `admin` + 四件套；
> ④ `theme` 与 `leisure-core` 零依赖——后者由服务端与 leisure-web 双端共享同一契约。

---

## 四、视觉资产分层（L1-L4）

本项目文档体系采用**四层图文资产**，各层职责与引用规范如下：

| 层级 | 资产 | 规格 | 引用位置 | 职责 |
| ---- | ---- | ---- | ---- | ---- |
| **L1 品牌层** | `public/yyc3-family.png` | **1800×450 原尺寸** | 文档**顶图**（本文档顶部） | 品牌识别：YYC³ AI Family 家族横幅，定义文档基调 |
| **L2 主题层** | `public/yyc3-matrix.png` | **1729×432 原尺寸** | 文档**中图**（本节下方） | 情感叙事：深栈矩阵主视觉，承接 monorepo 底座定位 |
| **L3 基线层** | `docs/.../phase6-ledger/visual-baseline/` | 61 张（p1/p2/p3/p4 × manifest） | 视觉快照台账 | 回归基准：`toHaveScreenshot`（maxDiff 0.5%）比对参照 |
| **L4 历史层** | `public/YYC3-Matrix-项目截图-导航分类/` | 69 张（8 大导航归档） | 拆分指导文档 | Before 锚点：迁移前视觉证据（源码+截图双证互证） |

<div align="center">

<img src="public/yyc3-matrix.png" width="1729" alt="YYC³ 深栈矩阵主视觉中图" title="YYC³ CloudPivot Intelli-Matrix（原图 1729×432）" />

*深栈矩阵 Monorepo 底座 —— 十三包深栈能力层托举七端（@yyc3/ai-family 87 件为最大特深域）*

</div>

### 图文规范

- **顶图/中图**：`<img>` 显式标注原尺寸 width（GitHub 渲染自动适配，原图点击可放大）；仅根级主文档使用，子文档不重复
- **架构图**：分层总览一律 ASCII 内联（` ```text ` 代码块）；包依赖拓扑用 Mermaid 内联（GitHub 原生渲染）——均随代码演进零维护成本，禁止外链图片画架构
- **截图资产**：入库 `public/` 或 `docs/**/`，配 `manifest.json` 元数据（路由/字节/body 长度/404 标记）
- **可视化比对**：像素级 diff 用 Pillow ImageChops（灰度 >30 灰阶阈值，<0.5% PASS）；a11y 用本地 `axe-core` 注入扫描
- **状态图标**：✅ 达成 / ◐ 部分 / ⬜ 未开始 / ⚠️ 存量登记 / ❌ 阻断

---

## 五、质量门禁与安全体系

### 本地八阶段（`pnpm gates` = `scripts/verify-gates.sh`）

| 阶段 | 门禁 | 当前状态 |
| ---- | ---- | ---- |
| **G0** | 包产物构建（tsup：core/store/ui/ide 等 exports→dist） | ✅ 全绿（G1/测试消费前置） |
| G1 | 十三包 tsc 全 0 | ✅ |
| G2 | 七端 tsc 全 0 | ✅ |
| G3 | 七端 build 全绿（含 Taro weapp） | ✅ |
| G4 | 失效 vi.mock 扫描 STALE=0 | ✅ |
| G5 | i18n 裸键扫描（端+包全覆盖） | ✅ 归零 |
| G6 | 复用率双口径报表 | ✅ 三端净 **83.5%**（DoD ≥80%） |
| **G7** | 目录全覆盖断言（apps/* 与 packages/* 必须入册） | ✅ |
| **G8** | 文档与纪律扫描（front matter / 品牌标语 / 相对链接 / id-Date.now 禁式棘轮） | ✅ |

### CI/CD（GitHub Actions · 四 job）

| job | 内容 | 当前 |
| ---- | ---- | ---- |
| **gates** | verify-gates（G0-G8）+ 13 包测试（串行防 OOM）+ 五端 vitest（web-full/sandbox/classic/desktop/ai-assistant） | ✅ |
| **coverage** | `pnpm -r --filter './packages/*' test:coverage`——7 包 85%×4 强门禁 + lcov 归档 | ✅ |
| **sast** | CodeQL（javascript-typescript） | ✅ |
| **lighthouse** | app-desktop 构建 + 起服 + perf ≥0.9（本地实测 0.94） | ✅ |

- **tag v\*** → `release.yml`：发布必过质量关 → Electron 三平台 matrix（mac dmg / win nsis / linux AppImage+deb）+ Docker GHCR（monorepo 化 Dockerfile）→ 产物 artifact 上传 + 通知汇总
- **npm 四件套**（`@yyc3-deepstack/*` 0.2.x）发布走 Package-Ops 治理「四关 → 版本锚定更新 → 发布 → 台账登记」，见 §三 血统注记

### 🔐 依赖安全体系（`pnpm audit` = 0 告警）

| 机制 | 说明 |
| ---- | ---- |
| **补丁线 overrides** | 根 `pnpm-workspace.yaml` 统一管理；runtime 优先、构建链分层（含 tar 8 / swiper 12 / WDS 5 / glob 14 等大版本跨越，七端 build 实证） |
| **发布隔离窗** | CI 强制 24h `minimumReleaseAge`——新发版依赖须精确钉 ≥24h 的补丁版本（如 tar 8.0.3），防供应链投毒 |
| **无补丁链物理移除** | `tools/stubs/`（download-git-repo / extract-zip）——上游停维护且无补丁，整链移出依赖树；误用显式报错，能力禁用令见安全闭环报告 |
| **exemption 台账** | `auditConfig.ignoreGhsas` 每条注明理由+补偿控制；**当前为空**（无残余豁免） |
| **自动补丁合并** | `dependabot-auto-merge.yml`：patch/minor 绿测后 `--auto --rebase` 自动合并（仓库仅允许 rebase） |

> 全程见 [docs/YYC3-质量-依赖安全闭环-20261204.md](docs/YYC3-质量-依赖安全闭环-20261204.md)：176 漏洞 → 0 的分层处置、Nest 11 升级与运行时验证、豁免/禁用台账。

### 核心纪律

- **验证矩阵**：任何改动后十三包 + 七端 tsc=0、`pnpm audit` 0 告警保持（`pnpm gates:quick` 一键）
- **端口纪律**：3030 起（3120 ai-assistant / 3040 leisure-web），被占用即上移（不 kill 外部进程）
- **不盲猜**：类型补录必须从真源文件取定义；遗产配置（CI/构建/overrides）必须本地首跑实证
- **偏差编号登记**：所有执行偏差沉淀至对应 phase ledger

---

## 六、开发者工作流（含 FAQ）

```text
新特性/修复
  │
  ├─ 1. 定位归属：业务域组件 → 对应 @yyc3 包；端侧仅壳/路由/config 绑定
  │
  ├─ 2. 开发：packages/*/src 直编（无需包构建）；app 消费走 workspace:*
  │        新组件 → 补包 exports 子路径 + barrel
  │
  ├─ 3. 类型：类型定义入 @yyc3-deepstack/core/types（单源）；端侧 types/*.ts 已翻正为纯桥
  │        i18n 新键 → zh-CN.ts + en-US.ts 双补（DeepStringify 契约 tsc 把关）
  │
  ├─ 4. 验证：pnpm gates:quick（六阶段）+ 相关域 vitest 抽测
  │
  ├─ 5. 文档：跨阶段结论同步 docs/ 对应执行日志 + 主文档版本号
  │
  └─ 6. 提交：分支 + PR（禁直推 main）；发布日打 tag v* 触发 release.yml
```

### 关键约定

| 项 | 约定 |
| ---- | ---- |
| 包消费 | `import { X } from "@yyc3-deepstack/<pkg>"`（四件套）或 `"@yyc3/<pkg>"`（九包）；子路径 kebab-file |
| 新包组件 | `packages/<pkg>/src/Foo.tsx` + exports 加 `"./foo": "./src/Foo.tsx"` + index barrel |
| 类型 | 唯一真源 `@yyc3-deepstack/core/types`；分件只做 `export type {...} from` 桥 |
| 环境声明 | d.ts 环境声明必须独立非模块文件（无顶层 import，否则降级为模块增强失效） |
| Electron 打包 | `CSC_IDENTITY_AUTO_DISCOVERY=false` + `electron-builder --mac --dir --publish never` |
| 视觉回归 | 改 UI 后重采四端截图 vs `visual-baseline/`（阈值 0.5%） |
| 依赖升级 | 一律 `pnpm audit` + 24h 隔离窗 + 七端 build 实证；新增无补丁依赖须走 stub/豁免台账 |
| 能力禁用 | `taro init` 远程模板下载、Chrome 自动下载（见安全闭环报告「能力禁用令」） |

### FAQ

| 问题 | 答案 |
| ---- | ---- |
| 端口被占用怎么办？ | **上移不 kill**（端口纪律）：3030 起顺延即可；ai-assistant 3120 / leisure-web 3040 |
| 页面跳到 Login 进不去？ | 未登录访问任意路由会重定向 Login，点击 **GHOST MODE** 全权进入（开发/演示态） |
| 改了包代码，app 里没生效？ | 四件套（core/store/ui/ide）exports 指向 `dist/`——先 `pnpm -r --filter './packages/*' build`（G0）；其余九包源码直编即时生效 |
| 测试怎么跑？只跑一个包行不行？ | 全量 `pnpm -r --filter './packages/*' test`；单包 `pnpm --filter @yyc3-deepstack/core test`。7 个包带 85%×4 覆盖门禁（CI 强制） |
| 怎么发版？ | 应用/桌面：打 `tag v*` 触发 `release.yml`（Electron 三平台 + GHCR）；npm 四件套：走 [Package-Ops](https://github.com/YYC-Cube/YYC3-Package-Ops) 治理四关（类型/构建/协议/测试+覆盖率） |
| 依赖能随意升级吗？ | 不能：`pnpm audit` 0 告警红线 + CI 24h `minimumReleaseAge` 隔离窗 + 七端 build 实证，三者缺一不可 |
| 新增端/包要登记吗？ | 要：G7 元门禁断言目录全覆盖——`apps/*` 与 `packages/*` 必须入 `scripts/verify-gates.sh` 门禁名单，否则红灯 |
| PR 有什么硬要求？ | 分支 + PR（禁直推 main，仓库仅允许 rebase）；CI 红灯的 PR 不予评审 |

---

## 七、文档体系索引

```text
docs/README.md                                # 📚 文档实况总导航（按类目：总览/架构/开发/测试/部署/安全/质量/贡献/归档）
docs/CHANGELOG.md                             # 🕰 变更日志（0.2.x 发版线 + 文档批次）
docs/YYC3-徽章体系-简要说明.md                # 🏷 README 徽章体系维护规范
docs/YYC3-团队资产-标准规范/YYC3-开发者-*.md  # 🧑‍💻 开发者文档束（快速入门/编码规范/架构/测试/部署运维/安全合规/插件/API接口/附录）
docs/YYC3-质量-测试覆盖率实况-20261204.md     # 覆盖率实况（7 包 ≥85 + 端侧路线）
docs/YYC3-质量-依赖安全闭环-20261204.md       # 依赖安全闭环（176→0 全程）
docs/YYC3-风险移交-台账/                      # 风险移交处置台账（含 v1.6.0 安全批次）
docs/YYC3-组件拆分-指导文档/
├── YYC3-四项目实况对比-统一拆分实施流程.md   # 主文档（v1.22）：四项目审计 + Phase 0-6 全程实录
├── YYC3-Phase6-执行日志.md                   # Phase 6 持续发布执行日志
├── phase0-ledger ~ phase6-ledger/            # 各阶段台账（视觉/a11y/包化/偏差登记）
│   └── phase6-ledger/visual-baseline/        # ★ 四端 61 张视觉基线 + manifest
└── （方法论 6 份 + 各 Phase 执行日志）
```

| 想了解 | 看 |
| ---- | ---- |
| 项目从哪来（四项目同源审计） | 主文档 §0-2 |
| 架构与包拓扑怎么定型的 | 主文档 Phase 2-5 + 各 phase ledger |
| 架构全景（交互式可视化） | [YYC3-开发者-架构总纲](docs/YYC3-团队资产-标准规范/YYC3-开发者-架构总纲.md) · [YYC3-可视化架构文档.html](docs/YYC3-代码组件-复用规划/YYC3-可视化架构文档.html) |
| 文档全目录导航（按类目） | [docs/README.md](docs/README.md) |
| API 接口契约（信封/鉴权/幂等/错误码） | [YYC3-开发者-API接口](docs/YYC3-团队资产-标准规范/YYC3-开发者-API接口.md) |
| 速查附录（术语/端口/命令/环境变量） | [YYC3-开发者-附录](docs/YYC3-团队资产-标准规范/YYC3-开发者-附录.md) |
| 徽章体系怎么维护 | [YYC3-徽章体系-简要说明](docs/YYC3-徽章体系-简要说明.md) |
| 质量门禁怎么用 | 本文 §五 + `scripts/verify-gates.sh` 头注释 |
| 覆盖率现状与路线 | [YYC3-质量-测试覆盖率实况-20261204](docs/YYC3-质量-测试覆盖率实况-20261204.md)（7 包 85×4 / 端侧 P1-P5） |
| 依赖安全怎么闭环 | [YYC3-质量-依赖安全闭环-20261204](docs/YYC3-质量-依赖安全闭环-20261204.md)（176→0 / stub 禁用令 / Nest 11） |
| 版本与发版时间线 | [docs/CHANGELOG.md](docs/CHANGELOG.md) |
| 风险移交与版本裁定 | [风险移交处置台账](docs/YYC3-风险移交-台账/DeepStack-Matrix-风险移交处置-20261107.md)（v1.6.0） |
| 视觉基线怎么比对 | `phase6-ledger/03/04` 台账 |
| 每一步的坑与教训 | 各 Phase 执行日志「关键实证」+ 偏差编号 |

---

## 八、社区与贡献

YYC³ 遵循开源社区标准治理三件套，欢迎任何形式的贡献：

| 文档 | 用途 |
| ---- | ---- |
| [行为准则](CODE_OF_CONDUCT.md) | Contributor Covenant v2.1 × YYC³ 五维驱动协作理念——社区行为底线与处置阶梯 |
| [贡献指南](CONTRIBUTING.md) | 环境准备 → 开发工作流 → 门禁自检 → 提交/PR 规范全流程 |
| [安全政策](SECURITY.md) | 受支持版本、漏洞私密报告渠道（GitHub Private Vulnerability Reporting / 邮件）、响应时限承诺 |

```text
我想…                     → 入口
├─ 报一个 Bug             → Issues（附最小复现 + 环境信息）
├─ 提一个新特性           → Issue 对齐方案 → CONTRIBUTING 全流程
├─ 直接改代码             → Fork → feat/* 分支 → pnpm gates:quick → PR
├─ 改文档/翻译            → docs/ 对应主题目录（YAML front matter 规范）
└─ 报告安全漏洞           → SECURITY.md（私密渠道，勿开公开 Issue）
```

> 安全漏洞**不走公开 Issue**，见 [SECURITY.md](SECURITY.md)。CI 红灯的 PR 不予评审。

---

## 九、变更历史

| 版本 | 日期 | 变更内容 | 作者 |
| ---- | ---- | -------- | ---- |
| v1.1.0 | 2026-12-05 | README 徽章体系五组制重构：修复视觉基线徽章断链 · 顶图对齐家族标规（yyc3-family.png 原尺寸 1800×450，matrix.png 移中图）· 补版本/文档/npm 血统徽章 · Electron 41→42 与 tsc 7 端计数校真 · 四行家族标语 · Mermaid 包依赖拓扑（13 包 package.json 实测）· 双 scope 血统注记 · FAQ · 变更历史 · 家族署名标尾；docs/ 实况总导航重写（v3.0.0 幽灵目录结构 → 实况 v4.0.0）+ CHANGELOG 新建 + 徽章说明 v1.1.0 | YYC³ Team |
| v1.0.0 | 2026-10-15 | README 初版（命名说明 + 五组徽章 23 枚 + ASCII 架构 + L1-L4 视觉分层 + 门禁体系 + 社区三件套） | YYC³ Team |

---

<div align="center">

**_YYC³_**（YanYuCloudCube™ · 注册商标）｜ 言启象限 | 语枢未来
***Words Initiate Quadrants, Language Serves as Core for the Future***
万象归元于云枢 ｜ 深栈智启新纪元
***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

**Copyright © 2025-2026 YanYuCloudCube™ Team** · <admin@0379.email>

</div>

<!-- yyc3:architecture -->
## 🧭 图标可视化架构

```text
┌──────────────────────────────────────────────────────────────┐
│  🖥️ 端层           web-full · sandbox · desktop(Electron)      │
│                    web-classic · leisure-web · ai-assistant    │
├──────────────────────────────────────────────────────────────┤
│  🧩 共享包层       core · store · ui · ide · leisure-core      │
│                    theme · business + 其他域包（13 包）          │
├──────────────────────────────────────────────────────────────┤
│  🛰️ 服务层         services/* · API / 后台能力                  │
├──────────────────────────────────────────────────────────────┤
│  ✅ 门禁与交付     gates · coverage · SAST · Lighthouse · CI     │
└──────────────────────────────────────────────────────────────┘
```

- **应用端**：`apps/*` 承载多端形态（Web / 桌面 / 小程序）。
- **共享包**：`packages/*` 提供领域与基础能力，工作区强制 `workspace:*`。
- **服务**：`services/*`；`scripts/verify-gates.sh` 与 CI 四作业保证质量门禁。

<!-- yyc3:dev-docs -->
## 📚 开发文档

| 文档 | 说明 |
| --- | --- |
| [00-项目现状审核报告](docs/yyc3-top-20261224/00-项目现状审核报告.md) | 基线、文档/CI/安全现状审核 |
| [01-任务规划与节点目标](docs/yyc3-top-20261224/01-任务规划与节点目标.md) | 目标、节点与验收标准 |
| [02-执行日志与进度跟踪](docs/yyc3-top-20261224/02-执行日志与进度跟踪.md) | 实施记录与验证证据 |
| [03-总结文档与状态同步](docs/yyc3-top-20261224/03-总结文档与状态同步.md) | 交付总结、残留与交接 |

社区规范：[贡献指南](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) · [安全政策](SECURITY.md) · [许可证](LICENSE)

---

> ***YanYuCloudCube***
> *言启象限 | 语枢未来*
> *Words Initiate Quadrants, Language Serves as Core for Future*
> *万象归元于云枢 | 深栈智启新纪元*
