---
file: apps/app-mp-artist/README.md
description: YYC³ LeisureManage 销售端小程序 — Taro4 weapp 构建产物 · 扫码签到签退/流水 · 快速开始与验证基线
author: YanYuCloudCube Team <admin@0379.email>
version: v1.0.0
created: 2026-12-10
updated: 2026-12-10
status: active
tags: [app],[readme],[mp-artist],[taro]
category: app
language: zh-CN
audience: developers
complexity: beginner
---

<div align="center">

**_YYC³_**（YanYuCloudCube™）｜ 言启象限 | 语枢未来
***Words Initiate Quadrants, Language Serves as Core for the Future***
万象归元于云枢 ｜ 深栈智启新纪元
***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

</div>

## 📌 规范速览

| 项 | 值 |
| ---- | ---- |
| 形态 | 微信小程序（Taro 4 · 构建产物 weapp） |
| 技术栈 | Taro 4.1 · React · TypeScript · `@yyc3/leisure-core` 领域枚举/错误码单源 |
| 命令 | `pnpm build:weapp`（CI G3 成员）· 微信开发者工具导入 `dist/` |
| 依赖安装 | 本目录 `npm install` 独立安装（不触根 pnpm-lock；leisure-core 经 `file:` 链接） |
| 测试 | 当前无 vitest 套件（覆盖率路线 P5） |
| 详细开发速查 | [README-DEV.md](README-DEV.md) |
| 标引入口 | [docs/README.md](../../docs/README.md) · [根 README](../../README.md) |

## 能力（阶段 5 交付）

- B1 注册绑定 / B2 扫码签到签退 / B4 我的流水
- 安全禁令：`taro init` 远程模板下载已禁用（stub 物理移除，见根 `pnpm-workspace.yaml` overrides 与 `tools/stubs/`）

---

<div align="center">

**_YYC³_**（YanYuCloudCube™）｜ 言启象限 | 语枢未来
***Words Initiate Quadrants, Language Serves as Core for the Future***
万象归元于云枢 ｜ 深栈智启新纪元
***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

**Copyright © 2025-2026 YanYuCloudCube™ Team** · <admin@0379.email>

</div>
