---
file: apps/app-sandbox-lite/README-DEV.md
description: YYC³ 沙盒精简版（Sandbox-Lite） — 开发速查 · 单目录独立应用 · 仓外独立运行闭环（2026-12-17 实测全绿）
author: YanYuCloudCube Team <admin@0379.email>
version: v1.0.0
created: 2026-12-17
updated: 2026-12-17
status: active
tags: [app],[dev],[sandbox-lite],[independent-run]
category: app
language: zh-CN
audience: developers
complexity: beginner
---

# YYC³ 沙盒精简版(Sandbox-Lite) · 开发速查(README-DEV)

> **_YanYuCloudCube_** ｜ 言启象限 | 语枢未来 ｜ *Words Initiate Quadrants, Language Serves as Core for the Future*

> 云枢多维智能运维矩阵的精简单目录形态 · vite 默认端口 5173 · 依赖 5 内部包（递归闭包）。

## 快速启动

```bash
cd apps/app-sandbox-lite
pnpm install && pnpm dev        # vite
```

| 校验 | 命令 |
|---|---|
| 生产构建 | `pnpm build`（tsc --noEmit && vite build，类型检查内含） |
| 单元测试 | `pnpm test`（vitest run） |

## 独立运行（仓外闭环）

2026-12-17 七端仓外独立运行验证实测（独立区 `/Volumes/Max/dsm-indie/sandbox-lite/`，全新解析 lockfile）：

| install | 包构建 | build | tsc | test |
|---|---|---|---|---|
| 0 错误 | 0 错误 | 0 错误（tsc 内含） | 内含于 build | 156 文件/2903 用例全绿 |

- **依赖闭包（5 包，递归闭包）**：`@yyc3-deepstack/{core,ui,store}` + `@yyc3/{business,ai-family}`——独立区须按 `apps/<端>/ + packages/<闭包>/` 同构布局全量拷入（闭包递归完备，无需再外溢其它包）。
- **独立区最小搭建四要点**：
  1. 布局：根 package.json（`packageManager: pnpm@12.11.2`,`engines.node>=22`）+ pnpm-workspace.yaml（`packages: apps/*+packages/*`）+ `apps/<端>/` + `packages/<闭包>/` + `tools/stubs/{download-git-repo,extract-zip}`（overrides 的 file: 引用必须实体存在）。
  2. 仓根 pnpm-workspace.yaml 的 pnpm 策略段必须随迁（pnpm 12 不读 package.json 的 pnpm 字段）：allowBuilds（缺=ERR_PNPM_IGNORED_BUILDS/esbuild postinstall 静默跳过）、overrides 50+ 条安全钉版、packageExtensions ~30 条 peer 补丁、blockExoticSubdeps、auditConfig。
  3. G0 顺序：先 `pnpm -r --filter './packages/*' build`（exports 指向 dist 的包）再端 build/test（theme/src 形制包除外）。
  4. 独立区 lockfile 全新解析生成（不拷仓根 lockfile）。
- **端特有说明**：`vitest.config.ts` 的测试态源码解析器（SRC_ROOTS）以相对路径 `../../packages/<pkg>/src` 把 `@yyc3-deepstack/*` 子路径解析到包 src 真实文件（import 与 vi.mock 落同一 id）——**依赖同构布局**：单端不带 packages 拷出时定位失败回落 dist，vi.mock 按 resolved id 拦截不一致 → mock 静默失效。仓外验证须保持 `apps/ + packages/` 平级结构。

---

<div align="center">

**_YYC³_**（YanYuCloudCube™）｜ 言启象限 | 语枢未来
***Words Initiate Quadrants, Language Serves as Core for the Future***
万象归元于云枢 ｜ 深栈智启新纪元
***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

**Copyright © 2025-2026 YanYuCloudCube™ Team** · <admin@0379.email>

</div>
