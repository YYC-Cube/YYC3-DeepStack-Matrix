---
file: YYC3-开发者-附录.md
description: YYC³ DeepStack-Matrix 开发者附录 — 术语表 / 端口与常驻进程 / 命令速查 / 环境变量 / 文档与资源索引
author: YanYuCloudCube Team <admin@0379.email>
version: v1.0.0
created: 2026-12-10
updated: 2026-12-10
status: stable
tags: [appendix],[glossary],[ports],[commands],[env]
category: appendix
language: zh-CN
audience: developers,operators
complexity: beginner
---

<div align="center">

# YYC³（YanYuCloudCube）开发者附录

> **_YanYuCloudCube_**
> _言启象限 | 语枢未来_
> **_Words Initiate Quadrants, Language Serves as Core for Future_**
> _万象归元于云枢 | 深栈智启新纪元_
> **_All things converge in cloud pivot; Deep stacks ignite a new era of intelligence_**

---

| 属性         | 值                           |
| ------------ | ---------------------------- |
| **文档版本** | v1.0.0                       |
| **发布日期** | 2026-12-10                   |
| **文档性质** | 开发者速查附录               |
| **适用范围** | 本仓全量端/包/服务           |

</div>

---

## 📋 目录

- [术语表](#术语表)
- [端口与常驻进程](#端口与常驻进程)
- [命令速查](#命令速查)
- [环境变量（服务端）](#环境变量服务端)
- [双 scope 包谱系](#双-scope-包谱系)
- [文档与资源索引](#文档与资源索引)

---

## 术语表

| 术语 | 释义 |
| ---- | ---- |
| **七端** | 4 同源 Web/桌面 + 沙箱版 + 小程序 + AI 浮窗独立应用 |
| **十三包** | `@yyc3/*` 九包（Family 血统）+ `@yyc3-deepstack/*` 四包（DeepStack 血统） |
| **服务一栈** | `services/leisure-api`（Nest 11 + Prisma/Postgres + Redis） |
| **G0-G8** | 本地门禁九阶段：G0 包产物构建 / G1 十三包 tsc / G2 七端 tsc / G3 七端 build / G4 vi.mock / G5 i18n 裸键 / G6 复用率 / G7 目录全覆盖断言 / G8 文档与纪律扫描（docs-lint） |
| **信封** | 统一响应体 `{code,msg,data}`；`code=0` 成功 |
| **幂等快照** | 写接口按 `Idempotency-Key` 落库首次响应，重放短路返回 |
| **幽灵依赖** | 未在 package.json 声明却因 pnpm 提升可解析的依赖（自包含审计必查） |
| **stub 禁用令** | `tools/stubs/`：无补丁漏洞链物理移除，能力禁用且误用显式报错 |
| **24h 隔离窗** | CI `minimumReleaseAge`——新发版依赖须精确钉 ≥24h 的补丁版本 |
| **棘轮阈值** | 覆盖率门槛锁定在已达成基线，只升不降 |

## 端口与常驻进程

| 端口 | 用途 | 备注 |
| ---- | ---- | ---- |
| 3030 | app-web-full | P1 完整版（首页时钟环） |
| 3031 | app-sandbox-lite | P2 沙箱版 |
| 3032 | app-desktop | P3 桌面版（Electron） |
| 3033 | app-web-classic | P4 经典版 |
| 3040 | app-leisure-web | 休闲管理 Web 端 |
| 3120 | app-ai-assistant | AI 浮窗独立应用（双形态） |
| 3001 | leisure-api dev | Nest 探测端口 |
| 3002 | leisure-api prod | **常驻进程，勿 pkill 一刀切** |
| 5434 | Postgres dev | 迁移用所有者账号 |
| 6380 | Redis dev | |
| 8080 | GitLab（192.168.3.45） | 第二条远程镜像 |

> 端口纪律：3030 起，被占用即上移，不 kill 外部进程。

## 命令速查

```bash
# 安装与开发
pnpm install                          # workspace 全量
pnpm --filter @yyc3/app-ai-assistant dev   # 任一端 dev（端口见上表）

# 质量门禁（提交前必过）
pnpm gates                            # G0-G8 全量（含七端 build）
pnpm gates:quick                      # 跳 build 快速版
pnpm audit                            # 依赖安全（当前 0 告警）

# 测试
pnpm -r --workspace-concurrency=1 --filter './packages/*' test   # 13 包（串行防 OOM）
pnpm -r --workspace-concurrency=1 --filter './packages/*' test:coverage  # 7 包 85×4 门禁

# 服务端
pnpm --filter @yyc3/leisure-api build        # tsc 构建
pnpm --filter @yyc3/leisure-api exec prisma generate   # Prisma 客户端
bash scripts/smoke-all-domains.sh            # 38 域冒烟（部署后必跑）
bash scripts/deploy-prod.sh                  # 生产编排（迁移→优雅重启；勿传参探测）
```

## 环境变量（服务端）

> 完整 schema 见 `services/leisure-api/src/config/env.ts`（zod 校验，缺失/非法启动即失败）。

| 变量 | 说明 |
| ---- | ---- |
| `DATABASE_URL` | 运行时受限账号连接串 |
| `DATABASE_URL_OWNER` | 迁移用所有者账号（deploy-prod.sh 读取） |
| `REDIS_URL` | 默认 `redis://127.0.0.1:6379`（本机 dev 6380） |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | ≥16 字符；双 token 签名密钥 |
| `PRESET_PASSWORD_TTL_HOURS` | 预置口令时限（默认 24） |
| `BUSINESS_DAY_CUT` | 日切时刻（默认 08:00） |
| `CORS_ORIGINS` | 生产白名单（逗号分隔 origin） |
| `SCENE_HMAC_KEY` | 现场屏签名密钥（生产必须替换） |
| `VOICE_BOX_URL` | 语音盒子模板（含 `{text}`，私网限定） |

## 双 scope 包谱系

| scope | 血统 | 包 | 发布线 |
| ---- | ---- | ---- | ---- |
| `@yyc3-deepstack/*` | DeepStack | core · store · ui · ide | npm 0.2.x（core/store/ui 0.2.0 · ide 0.2.1） |
| `@yyc3/*` | Family | theme · business · ai · admin · monitor · ops · ai-family · shell · leisure-core | workspace 0.1.x 内消费 |

## 文档与资源索引

| 主题 | 入口 |
| ---- | ---- |
| 文档总导航 | [docs/README.md](../README.md) |
| 快速入门 / 编码规范 / 测试策略 | [YYC3-开发者-快速入门](YYC3-开发者-快速入门.md) · [编码规范](YYC3-开发者-编码规范.md) · [测试策略](YYC3-开发者-测试策略.md) |
| 架构总纲 / 部署运维 / 安全合规 | [架构总纲](YYC3-开发者-架构总纲.md) · [部署运维](YYC3-开发者-部署运维.md) · [安全合规](YYC3-开发者-安全合规.md) |
| 插件开发 / API 接口 | [插件开发指南](YYC3-开发者-插件开发指南.md) · [API 接口](YYC3-开发者-API接口.md) |
| 质量实况 | [测试覆盖率实况](../YYC3-质量-测试覆盖率实况-20261204.md) · [依赖安全闭环](../YYC3-质量-依赖安全闭环-20261204.md) |
| 风险台账 | [风险移交处置台账](../YYC3-风险移交-台账/DeepStack-Matrix-风险移交处置-20261107.md) |
| 团队标规 | [文档闭环](YYC3-团队通用-标规文档/YYC3-团队规范-文档闭环.md) · [开发标准](YYC3-团队通用-标规文档/YYC3-团队规范-开发标准.md) · [五维驱动](YYC3-团队通用-标规文档/YYC3-团队核心-五维驱动.md) |

---

<div align="center">

**© 2025-2026 YanYuCloudCube™. All Rights Reserved.**

「***YanYuCloudCube***」 · 「***<admin@0379.email>***」

*All things converge in cloud pivot; Deep stacks ignite a new era of intelligence*

</div>
