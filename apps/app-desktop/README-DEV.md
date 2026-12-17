---
file: apps/app-desktop/README-DEV.md
description: YYC³ 桌面版（P3，端口 3032） — 开发速查 · Electron 42 桌面应用 · 仓外独立运行闭环（2026-12-17 实测全绿）
author: YanYuCloudCube Team <admin@0379.email>
version: v1.0.0
created: 2026-12-17
updated: 2026-12-17
status: active
tags: [app],[dev],[desktop],[independent-run]
category: app
language: zh-CN
audience: developers
complexity: beginner
---

# YYC³ 桌面版(P3) · 开发速查(README-DEV)

> **_YanYuCloudCube_** ｜ 言启象限 | 语枢未来 ｜ *Words Initiate Quadrants, Language Serves as Core for the Future*

> 端口 3032 · Electron 42 桌面应用 · 与 app-web-full/app-web-classic 三端同源（共享 12 内部包）。

## 快速启动

```bash
cd apps/app-desktop
pnpm install && pnpm dev             # vite,http://localhost:3032
pnpm electron:dev                    # vite + electron 主进程联调
```

| 校验 | 命令 |
|---|---|
| 类型检查 | `pnpm type-check`（tsc --noEmit） |
| 生产构建 | `pnpm build`（tsc -p electron/tsconfig.json && vite build） |
| 单元测试 | `pnpm test:ci`（vitest run）/ `pnpm test:coverage` |

## 独立运行（仓外闭环）

2026-12-17 七端仓外独立运行验证实测（独立区 `/Volumes/Max/dsm-indie/desktop/`，全新解析 lockfile）：

| install | 包构建 | build | tsc | test |
|---|---|---|---|---|
| 0 错误 | 0 错误 | 0 错误 | 0 错误 | 285 文件/5053 用例全绿 |

- **依赖闭包（12 包）**：`@yyc3/{theme,admin,monitor,ops,ai-family,shell,ai,business}` + `@yyc3-deepstack/{ui,core,store,ide}`——独立区须按 `apps/<端>/ + packages/<闭包>/` 同构布局全量拷入。
- **独立区最小搭建四要点**：
  1. 布局：根 package.json（`packageManager: pnpm@12.11.2`,`engines.node>=22`）+ pnpm-workspace.yaml（`packages: apps/*+packages/*`）+ `apps/<端>/` + `packages/<闭包>/` + `tools/stubs/{download-git-repo,extract-zip}`（overrides 的 file: 引用必须实体存在）。
  2. 仓根 pnpm-workspace.yaml 的 pnpm 策略段必须随迁（pnpm 12 不读 package.json 的 pnpm 字段）：allowBuilds（缺=ERR_PNPM_IGNORED_BUILDS/electron·electron-winstaller·esbuild postinstall 静默跳过）、overrides 50+ 条安全钉版、packageExtensions ~30 条 peer 补丁、blockExoticSubdeps、auditConfig。
  3. G0 顺序：先 `pnpm -r --filter './packages/*' build`（exports 指向 dist 的包）再端 build/test（theme/src 形制包除外）。
  4. 独立区 lockfile 全新解析生成（不拷仓根 lockfile）。
- **端特有说明**：`build:electron`/`build:mac`/`build:win`/`build:linux` 等打包脚本需 electron 工具链（electron-builder 下载二进制），**不在仓外闭环口径**——闭环只验 `pnpm build`（vite 产物，含 electron 主进程 tsc）+ tsc + vitest；桌面安装包打包仍在仓内工具链环境执行。审核中 `src/imports` 的 `../../../` 命中为溯源存档（provenance 归档文件），非源码逃逸，属误报已排除。

---

<div align="center">

**_YYC³_**（YanYuCloudCube™）｜ 言启象限 | 语枢未来
***Words Initiate Quadrants, Language Serves as Core for the Future***
万象归元于云枢 ｜ 深栈智启新纪元
***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

**Copyright © 2025-2026 YanYuCloudCube™ Team** · <admin@0379.email>

</div>
