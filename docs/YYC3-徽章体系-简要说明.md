---
file: docs/YYC3-徽章体系-简要说明.md
description: YYC³ CloudPivot Intelli-Matrix README 徽章体系说明（五组制 · 静态真链纪律）
author: YanYuCloudCube <admin@0379.email>
version: v1.1.0
created: 2026-10-15
updated: 2026-12-05
status: active
tags: [readme],[badges],[ci],[quality-gates]
category: guide
---

# 🏷️ README 徽章体系简要说明

> **定位**：README 顶部徽章是本仓库质量状态的「仪表盘」——实时状态自动刷新，门禁基线实证快照，技术栈静态标识。本文档说明**五组徽章**的来源、刷新机制与维护规范。
>
> **v1.1.0（2026-12-05）**：重构为五组制并补齐缺失徽章（版本 / 文档总导航 / npm 血统）；修复视觉基线徽章断链；校真两处失真数值（tsc 计数「6 apps」→ 七端 G2 实测、Electron 41 → 42 实测 ^42.11.18）；确立「静态真链」纪律条款。

## 一、总览

| 分组 | 数量 | 数据来源 | 刷新方式 |
| ---- | ---- | -------- | -------- |
| ① 品牌与仓库 | 4 | 仓库元数据 + npm registry 实证 | 手动维护（发版/换License时） |
| ② CI 与发布 | 2 | GitHub Actions | push 自动刷新 / 静态真链 |
| ③ 质量门禁基线 | 8 | 本地 gates 实证快照 | 手动维护（数值漂移必须同步） |
| ④ 技术栈 | 9 | package.json 依赖声明 | 依赖大版本变更时手动同步 |
| ⑤ 文档与治理 | 6 | 文档导航 + CI 配置 + 社区标准文件 | 稀疏手动维护 |

合计 **29 枚**，全部使用 shields.io 静态徽章或 GitHub Actions 原生徽章，零第三方统计服务、零追踪脚本。

## 二、分组明细

### ① 品牌与仓库（静态真链）

| 徽章 | 链接 | 说明 |
| ---- | ---- | ---- |
| License MIT | [LICENSE](../LICENSE) | 静态文本徽章（gh api 实测 `mit`，2026-12-05） |
| PRs welcome | GitHub pulls 页 | 贡献入口 |
| @yyc3-deepstack 四件套 0.2.x | [npm org](https://www.npmjs.com/org/yyc3-deepstack) | DeepStack 血统发布线实证（core/store/ui 0.2.0 · ide 0.2.1） |
| monorepo v1.0.0 | [package.json](../package.json) | 根包版本徽章 |

### ② CI 与发布

| 徽章 | 数据源 | 说明 |
| ---- | ------ | ---- |
| CI 质量门禁 | `.github/workflows/ci.yml` | 主干门禁四 job，push/PR 自动触发；**GitHub 原生 badge.svg 实时直出**（本仓为公开仓 + push→main 直跑，动态徽章真实渲染，2026-12-05 main 绿） |
| 发布 tag v* → release.yml | [release workflow 页](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/actions/workflows/release.yml) | **静态真链**（release.yml 为 tag 触发、尚零运行——原生徽章会显示 no status，故用灰色静态徽章链 workflow 页，不伪造状态） |

### ③ 质量门禁基线（本地 gates 实证快照）

| 徽章 | 数值 | 实证来源 |
| ---- | ---- | -------- |
| 门禁 G1-G7 | 全绿 | [scripts/verify-gates.sh](../scripts/verify-gates.sh)（G0 包构建 → G7 目录全覆盖断言） |
| tsc | 13 pkgs · 7 apps · 0 errors | G1（十三包）+ G2（七端）严格模式编译 |
| 包覆盖率 | 7 包×85%（四项） | [覆盖率实况](./YYC3-质量-测试覆盖率实况-20261204.md)，CI coverage job 强门禁 |
| i18n 裸键 | 0 · 1220 keys | [scripts/i18n-bare-key-scan.mjs](../scripts/i18n-bare-key-scan.mjs) |
| 三端净承接率 | 83.5% · DoD≥80% | [scripts/reuse-report.mjs](../scripts/reuse-report.mjs) 双口径报表 |
| pnpm audit | 0 vulnerabilities | [依赖安全闭环](./YYC3-质量-依赖安全闭环-20261204.md) |
| 视觉基线 | 61 张 · diff≤0.5% | [YYC3-组件拆分-指导文档/](./YYC3-组件拆分-指导文档/) 四端快照台账（v1.0.0 时此徽章链接损坏，v1.1.0 修复） |
| 测试 | 13 包+五端 · CI 四 job | [ci.yml](../.github/workflows/ci.yml) |

**刷新机制**：静态徽章，数值为最近一次全量门禁的实证快照。**数值漂移时必须同步更新**（如承接率报表重跑后变化、快照基线张数增减），防止徽章失真。

### ④ 技术栈（package.json 实测锚定）

React 19 · TypeScript strict · Vite 8 · **Electron 42**（app-desktop `^42.11.18` 实测；v1.0.0 曾写 41，已校真） · Tailwind CSS · shadcn/ui + Radix · Node ≥22 · pnpm workspace 12（`pnpm@12.11.2` corepack 锚定）· Vitest 分片

**刷新机制**：跟随根 [package.json](../package.json) 与各端依赖声明。大版本升级时手动同步徽章版本号（如 Vite 8 → 9）。

### ⑤ 文档与治理

| 徽章 | 跳转/含义 |
| ---- | --------- |
| docs 文档总导航 | [docs/README.md](./README.md)（v4.0.0 实况导航） |
| SAST CodeQL | [Security 标签页](https://github.com/YYC-Cube/YYC3-DeepStack-Matrix/security/code-scanning) 静态扫描 |
| Lighthouse perf≥0.9 · 实测0.94 | [ci.yml](../.github/workflows/ci.yml) Lighthouse CI 门禁 |
| 贡献指南 CONTRIBUTING | [CONTRIBUTING.md](../CONTRIBUTING.md) 开发工作流 + 门禁自检 + 提交/PR 规范 |
| Contributor Covenant v2.1 | [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) 行为准则（标准绿 `4c1` 配色） |
| 安全政策 SECURITY.md | [SECURITY.md](../SECURITY.md) 漏洞私密报告渠道 + 响应时限承诺 |

## 三、维护规范

### 3.1 静态真链纪律（2026-12-05 定案，与家族 apps 线范式对齐）

1. **不伪造状态**：凡挂状态类徽章，其渲染结果必须可实证。私有仓不挂依赖远端状态的动态徽章（shields 动态徽章在私有仓渲染 not found）；本仓为公开仓，仅保留**实证可渲染**的 CI 原生徽章。
2. **零运行的 workflow 不挂动态徽章**：显示 no status 即失真——改用灰色静态徽章链 workflow 页（如 release.yml 现状）；该 workflow 首跑后可评估切回原生徽章。
3. **不挂 last-commit/issue 类动态徽章**（动态性无质量含义且私有仓必挂）。
4. **license 用静态文本徽章**，改动 License 类型时以 `gh api repos/YYC-Cube/YYC3-DeepStack-Matrix --jq .license.spdx_id` 实测后再改。

### 3.2 何时更新哪组

| 触发事件 | 动作 |
| -------- | ---- |
| 门禁脚本重跑且数值变化 | 同步 ③ 组对应徽章 URL 中的数值段 |
| 依赖大版本升级（React/Vite/Electron/Tailwind） | 同步 ④ 组版本号 |
| workflow 文件改名/增删 | 同步 ② 组徽章路径 |
| 四件套 npm 发版（0.2.x → 0.3.x） | 同步 ① 组血统徽章 + [CHANGELOG](./CHANGELOG.md) |
| pnpm / Node 版本要求调整 | 同步 ④ 组徽章 |
| 社区三件套文件改名/迁移 | 同步 ⑤ 组链接 + 根 README §七 索引 |

### 3.3 编辑注意

1. **URL 编码**：中文与特殊字符（空格、`≥`、`·`、`*`）在 shields.io URL 中需百分号编码，直接改 badge 文本易破坏渲染——建议复制既有徽章行改值再整体替换。
2. **链接完整性**：凡有实证产物的徽章必须携带 `[![...](...)](目标)` 跳转链接且目标必须实存（v1.1.0 全量核验）；纯标识类（④ 组）不强制。**禁止在链接目标里误粘多行文本**（v1.0.0 视觉基线徽章事故教训）。
3. **分组注释**：README 中以 `<!-- ═══ 组①... -->` 注释分隔五组，新增徽章须归入对应分组并保持注释锚点不变。
4. **零追踪底线**：禁止引入需要远端动态渲染的私有徽章服务；现有 shields.io / GitHub 原生两类来源之外的引入需评审。

### 3.4 与门禁体系的关系

徽章是「展示层」，门禁是「证据层」：

```
scripts/verify-gates.sh (G0-G7)  ──实证──▶  ③ 组徽章数值
.github/workflows/ci.yml         ──直出──▶  ② 组 CI 实时状态
依赖声明 + engines/packageManager ──标识──▶  ④ 组
npm registry + gh api 实测        ──实证──▶  ① 组（血统/License）
```

徽章数值必须能在本地复现（`pnpm gates:quick`），任何「徽章绿了但门禁跑不出该数值」的状态都视为失真，需回溯修复。

## 四、变更记录

| 版本 | 日期 | 变更 |
| ---- | ---- | ---- |
| v1.1.0 | 2026-12-05 | 五组制重构（23→29 枚）；补版本/文档/npm 血统徽章；修视觉基线断链；校真 tsc 七端计数与 Electron 42；新增 §3.1 静态真链纪律 |
| v1.0.0 | 2026-10-15 | 初版（四组 23 枚说明） |

---

**维护方**: YanYuCloudCube
**反馈渠道**: <admin@0379.email>

> **_YYC³_**（YanYuCloudCube™ · 注册商标）｜ 言启象限 | 语枢未来
> ***Words Initiate Quadrants, Language Serves as Core for the Future***
> 万象归元于云枢 ｜ 深栈智启新纪元
> ***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***
