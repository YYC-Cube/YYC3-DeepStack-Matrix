---
file: apps/app-ai-assistant/README-DEV.md
description: YYC³ AI 浮窗独立应用 — 开发速查 · 端口 3120 · 自包含红线与仓外独立运行闭环（2026-12-17 实测全绿）
author: YanYuCloudCube Team <admin@0379.email>
version: v1.0.0
created: 2026-12-17
updated: 2026-12-17
status: active
tags: [app],[dev],[ai-assistant],[self-contained]
category: app
language: zh-CN
audience: developers
complexity: beginner
---

# YYC³ AI 浮窗独立应用 · 开发速查(README-DEV)

> **_YanYuCloudCube_** ｜ 言启象限 | 语枢未来 ｜ *Words Initiate Quadrants, Language Serves as Core for the Future*

> 端口 3120 · 独立应用/宿主可插拔双形态 · 七端中唯一**零内部依赖**端（源码全实体拷贝）。

## 快速启动

```bash
cd apps/app-ai-assistant
pnpm install && pnpm dev        # vite,http://localhost:3120
```

| 校验 | 命令 |
|---|---|
| 类型检查 | `pnpm type-check`（tsc --noEmit） |
| 生产构建 | `pnpm build`（tsc --noEmit && vite build） |
| 单元测试 | `pnpm test`（vitest run）/ `pnpm test:coverage` |

自包含红线（零中转拉取/依赖全 registry/字体媒体全本地）细则见 [docs/SELF-CONTAINED.md](docs/SELF-CONTAINED.md)。

## 独立运行（仓外闭环）

2026-12-17 七端仓外独立运行验证实测（独立区 `/Volumes/Max/dsm-indie/ai-assistant/`，全新解析 lockfile）：

| install | 内部包 | build | tsc | test |
|---|---|---|---|---|
| 0 错误 | 0（完全自包含） | 0（2.21s） | 0 错误 | 50 文件/572 用例全绿 |

- **依赖闭包**：无——本端无任何内部 workspace 依赖，独立区只需拷 `apps/app-ai-assistant/` 单目录即成闭环。
- **独立区最小搭建四要点**：
  1. 布局：根 package.json（`packageManager: pnpm@12.11.2`,`engines.node>=22`）+ pnpm-workspace.yaml（`packages: apps/*+packages/*`）+ `apps/<端>/`（+`packages/<闭包>/`，本端为空）+ `tools/stubs/{download-git-repo,extract-zip}`（overrides 的 file: 引用必须实体存在）。
  2. 仓根 pnpm-workspace.yaml 的 pnpm 策略段必须随迁（pnpm 12 不读 package.json 的 pnpm 字段）：allowBuilds（缺=ERR_PNPM_IGNORED_BUILDS/postinstall 静默跳过）、overrides 50+ 条安全钉版、packageExtensions ~30 条 peer 补丁、blockExoticSubdeps、auditConfig。
  3. G0 顺序：先 `pnpm -r --filter './packages/*' build`（exports 指向 dist 的包）再端 build/test（theme/src 形制包除外；本端无内部包，此步空转）。
  4. 独立区 lockfile 全新解析生成（不拷仓根 lockfile）。
- **端特有说明**：自包含红线与历史治理记录全在 [docs/SELF-CONTAINED.md](docs/SELF-CONTAINED.md)（字体本地化 16 处 404 修复、媒体资产 65 文件补齐等），此处不重复；本轮仓外复验 install/build/tsc/test 全 0 全绿，与该红线口径一致。

---

<div align="center">

**_YYC³_**（YanYuCloudCube™）｜ 言启象限 | 语枢未来
***Words Initiate Quadrants, Language Serves as Core for the Future***
万象归元于云枢 ｜ 深栈智启新纪元
***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

**Copyright © 2025-2026 YanYuCloudCube™ Team** · <admin@0379.email>

</div>
