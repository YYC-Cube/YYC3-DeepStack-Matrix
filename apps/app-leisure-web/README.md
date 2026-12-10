---
file: apps/app-leisure-web/README.md
description: YYC³ LeisureManage Web 管理端 — 端口 3040 · 门店参数/包厢房号/PWA · 快速开始与验证基线
author: YanYuCloudCube Team <admin@0379.email>
version: v1.0.0
created: 2026-12-10
updated: 2026-12-10
status: active
tags: [app],[readme],[leisure-web]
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
| 端口 | `3040` |
| 形态 | Web 管理端（店长/经理工作台 · PWA · 移动断点 BottomNav） |
| 技术栈 | React 19 · Vite · `@yyc3/ui` 组件库 · `@yyc3/leisure-core` 领域单源 |
| 命令 | `pnpm dev`（3040）· `pnpm build` |
| 测试 | 当前无 vitest 套件（覆盖率路线见 `docs/YYC3-质量-测试覆盖率实况-20261204.md` P5） |
| 服务依赖 | `services/leisure-api`（dev :3001 / prod :3002） |
| 详细开发速查 | [README-DEV.md](README-DEV.md) |
| 标规入口 | [docs/README.md](../../docs/README.md) · [根 README](../../README.md) |

## 页面与能力（阶段 3/4 交付）

- A1-A20 管理页 + 门店参数 + 包厢房号管理
- PWA：manifest / 安装流 / 移动断点 BottomNav
- A15 报备现场屏：全屏二维码页

---

<div align="center">

**_YYC³_**（YanYuCloudCube™）｜ 言启象限 | 语枢未来
***Words Initiate Quadrants, Language Serves as Core for the Future***
万象归元于云枢 ｜ 深栈智启新纪元
***All things converge in the cloud pivot; Deep stacks ignite a new era of intelligence***

**Copyright © 2025-2026 YanYuCloudCube™ Team** · <admin@0379.email>

</div>
